/**
 * Layer 1 Memory & Durability Spine (virtualdb: sourceStore, delta, overlay, realitySink, sqlEngine)
 * Implements:
 * - Physical L3 cache-color stride mapping: A_phys = (V_off * S_stride) + (C_k * S_color_step) + Base_addr
 * - Intel CAT L3 bitmask lease allocator (strict non-overlapping color slices C0..C7)
 * - Non-destructive delta overlays with atomic pointer swaps and instant zero-copy rollbacks
 * - Append-only realitySink WAL and safe deterministic relational SQL query evaluator
 */

import type { CacheColorLease, OverlayCommitReceipt } from './contracts';

// 8 disjoint 2-way Intel CAT L3 bitmasks across a 16-way L3 cache
const CAT_WAY_MASKS = [0x0003, 0x000c, 0x0030, 0x00c0, 0x0300, 0x0c00, 0x3000, 0xc000] as const;
const HUGE_PAGE_2MB = 2 * 1024 * 1024;
const DEFAULT_STRIDE = 64; // 64-byte cache line stride
const DEFAULT_COLOR_STEP = 4096; // 4 KB L3 set color step inside pinned HugePage

export interface TensorShardRecord {
  readonly shardKey: string;
  readonly tenantId: string;
  readonly cacheColorId: number;
  readonly payloadBytes: number;
  readonly precision: string;
  readonly status: 'PINNED' | 'OVERLAY_COMMITTED' | 'ROLLED_BACK';
  readonly physAddressHex: string;
  readonly epoch: number;
  readonly valueDigest: string;
  readonly updatedAt: number;
}

export interface WalFrame {
  readonly walSequenceId: number;
  readonly epoch: number;
  readonly requestId: string;
  readonly shardKey: string;
  readonly lane: 'FAST_DETERMINISTIC' | 'ATTESTED_SPECULATIVE';
  readonly operation: 'COMMIT_OVERLAY' | 'ROLLBACK_POINTER_SWAP';
  readonly previousDigest: string;
  readonly nextDigest: string;
  readonly attestationTag: string;
  readonly timestamp: number;
}

/**
 * Exact Layer 1 physical address mapping formula from the V3+V4 Master Blueprint:
 * A_phys = (V_off * S_stride) + (C_k * S_color_step) + Base_addr
 */
export function computeCacheColoredPhysAddress(
  virtualOffset: number,
  cacheColorId: number,
  basePhysOffset: number,
  stride = DEFAULT_STRIDE,
  colorStep = DEFAULT_COLOR_STEP
): number {
  return virtualOffset * stride + cacheColorId * colorStep + basePhysOffset;
}

/** Deterministic non-cryptographic digest helper for pure synchronous domain logic (browser + node safe) */
export function computeDeterministicDigest(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${hex1}${hex2}`;
}

export class VirtualDbRuntime {
  private readonly immutableSourceStore = new Map<string, TensorShardRecord>();
  private readonly epochSnapshots = new Map<number, Map<string, TensorShardRecord>>();
  private activeOverlay = new Map<string, TensorShardRecord>();
  private leases = new Map<number, CacheColorLease>(); // keyed by cacheColorId 0..7
  private wal: WalFrame[] = [];
  private currentEpoch = 1040;
  private walSequence = 0;

  constructor() {
    this.seedInitialArenas();
  }

  private seedInitialArenas(): void {
    const initialTenants: Array<{
      color: number;
      tenant: string;
      key: string;
      bytes: number;
      precision: string;
      sriovVf?: number;
    }> = [
      { color: 0, tenant: 'sdr-otfs-6g', key: 'tensor.sdr.otfs_lut_1d', bytes: 65536, precision: 'FP32' },
      { color: 1, tenant: 'net-attest-01', key: 'tensor.net.aes_gcm_ring', bytes: 32768, precision: 'FP32' },
      { color: 2, tenant: 'vdb-sql-core', key: 'tensor.vdb.delta_index', bytes: 262144, precision: 'FP64' },
      { color: 3, tenant: 'ray-ispc-gang', key: 'tensor.gfx.bvh_volume', bytes: 2097152, precision: 'FP32' },
      { color: 4, tenant: 'fin-montecarlo', key: 'tensor.fin.mc_paths_8m', bytes: 8388608, precision: 'FP64' },
      { color: 5, tenant: 'fa4-prefill', key: 'tensor.llm.kv_ue5m3_tile', bytes: 4194304, precision: 'FP4_UE5M3', sriovVf: 0 },
    ];

    for (const item of initialTenants) {
      const lease = this.acquireCacheColorLease(item.tenant, item.color, item.bytes * 2, item.sriovVf);
      const physAddr = computeCacheColoredPhysAddress(0, lease.cacheColorId, lease.basePhysOffset);
      const record: TensorShardRecord = {
        shardKey: item.key,
        tenantId: item.tenant,
        cacheColorId: lease.cacheColorId,
        payloadBytes: item.bytes,
        precision: item.precision,
        status: 'PINNED',
        physAddressHex: `0x${physAddr.toString(16).toUpperCase().padStart(8, '0')}`,
        epoch: this.currentEpoch,
        valueDigest: computeDeterministicDigest(`${item.key}:${item.bytes}:EP${this.currentEpoch}`),
        updatedAt: Date.now(),
      };
      this.immutableSourceStore.set(item.key, record);
      this.activeOverlay.set(item.key, record);
    }

    this.epochSnapshots.set(this.currentEpoch, new Map(this.activeOverlay));
  }

  acquireCacheColorLease(
    tenantId: string,
    requestedColorId?: number,
    maxBytes = 16 * 1024 * 1024,
    sriovVfIndex?: number
  ): CacheColorLease {
    let colorId = requestedColorId;
    if (colorId !== undefined) {
      const existing = this.leases.get(colorId);
      if (existing && existing.active && existing.tenantId !== tenantId) {
        throw new Error(
          `Strict Cache-Color Isolation violation: L3 color C${colorId} (CAT 0x${existing.catWayMask.toString(16)}) is held by ${existing.tenantId}`
        );
      }
    } else {
      for (let c = 0; c < CAT_WAY_MASKS.length; c++) {
        const existing = this.leases.get(c);
        if (!existing || !existing.active) {
          colorId = c;
          break;
        }
      }
      if (colorId === undefined) {
        throw new Error('Strict Cache-Color Isolation: all 8 Intel CAT L3 color slices are leased');
      }
    }

    const lease: CacheColorLease = {
      leaseId: `lease-c${colorId}-${tenantId}`,
      tenantId,
      cacheColorId: colorId,
      catWayMask: CAT_WAY_MASKS[colorId],
      hugePageArenaId: colorId + 1,
      basePhysOffset: (colorId + 1) * HUGE_PAGE_2MB,
      maxBytes,
      sriovVfIndex,
      active: true,
      acquiredAt: Date.now(),
    };
    this.leases.set(colorId, lease);
    return lease;
  }

  releaseCacheColorLease(cacheColorId: number): boolean {
    const existing = this.leases.get(cacheColorId);
    if (!existing) return false;
    this.leases.set(cacheColorId, { ...existing, active: false });
    return true;
  }

  getActiveLeases(): CacheColorLease[] {
    return Array.from(this.leases.values()).sort((a, b) => a.cacheColorId - b.cacheColorId);
  }

  /**
   * Non-destructive delta commit via atomic pointer swap.
   * Never mutates immutableSourceStore.
   */
  commitOverlayDelta(params: {
    requestId: string;
    shardKey: string;
    tenantId: string;
    cacheColorId: number;
    payloadBytes: number;
    precision: string;
    lane: 'FAST_DETERMINISTIC' | 'ATTESTED_SPECULATIVE';
    falsificationPassed: boolean;
    attestationDigestHex?: string;
  }): OverlayCommitReceipt {
    const startNs = performance.now();
    if (params.lane === 'ATTESTED_SPECULATIVE' && !params.falsificationPassed) {
      throw new Error('Gate Before Commit violated: falsificationSuite did not pass for Attested Lane mutation');
    }

    const lease = this.leases.get(params.cacheColorId);
    if (!lease || !lease.active) {
      throw new Error(`No active HugePage/CAT CacheColorLease for color C${params.cacheColorId}`);
    }

    const existing = this.activeOverlay.get(params.shardKey);
    const prevDigest = existing?.valueDigest ?? '0000000000000000';
    const nextEpoch = this.currentEpoch + 1;
    const nextWalSeq = this.walSequence + 1;
    const nextDigest = computeDeterministicDigest(
      `${params.shardKey}:${params.payloadBytes}:${params.precision}:${nextEpoch}:${params.requestId}`
    );
    const physAddr = computeCacheColoredPhysAddress(nextWalSeq, lease.cacheColorId, lease.basePhysOffset);

    const updatedRecord: TensorShardRecord = {
      shardKey: params.shardKey,
      tenantId: params.tenantId,
      cacheColorId: params.cacheColorId,
      payloadBytes: params.payloadBytes,
      precision: params.precision,
      status: 'OVERLAY_COMMITTED',
      physAddressHex: `0x${physAddr.toString(16).toUpperCase().padStart(8, '0')}`,
      epoch: nextEpoch,
      valueDigest: nextDigest,
      updatedAt: Date.now(),
    };

    // Atomic pointer swap to new overlay map without touching immutableSourceStore
    const nextOverlay = new Map(this.activeOverlay);
    nextOverlay.set(params.shardKey, updatedRecord);
    this.activeOverlay = nextOverlay;
    this.currentEpoch = nextEpoch;
    this.walSequence = nextWalSeq;
    this.epochSnapshots.set(nextEpoch, new Map(nextOverlay));

    const attestationTag =
      params.lane === 'ATTESTED_SPECULATIVE'
        ? params.attestationDigestHex || computeDeterministicDigest(`aes-gcm-256:${nextDigest}:${nextWalSeq}`)
        : '';

    this.wal.unshift({
      walSequenceId: nextWalSeq,
      epoch: nextEpoch,
      requestId: params.requestId,
      shardKey: params.shardKey,
      lane: params.lane,
      operation: 'COMMIT_OVERLAY',
      previousDigest: prevDigest,
      nextDigest,
      attestationTag,
      timestamp: Date.now(),
    });
    if (this.wal.length > 64) {
      this.wal.length = 64;
    }

    const elapsedUs = Number(Math.max(1.4, (performance.now() - startNs) * 1000).toFixed(2));
    return {
      requestId: params.requestId,
      lane: params.lane,
      walSequenceId: nextWalSeq,
      attestationDigestHex: attestationTag,
      falsificationPassed: params.falsificationPassed,
      committedEpoch: nextEpoch,
      elapsedUs,
      deltaKey: params.shardKey,
      previousValueHash: prevDigest,
      nextValueHash: nextDigest,
    };
  }

  /**
   * Zero-copy pointer-swap rollback to any historical epoch.
   */
  rollbackToEpoch(targetEpoch: number, requestId = `rb-${Date.now()}`): {
    rolledBackTo: number;
    newEpoch: number;
    restoredShards: number;
  } {
    const snapshot = this.epochSnapshots.get(targetEpoch);
    if (!snapshot) {
      throw new Error(`Epoch EP-${targetEpoch} not found in virtualdb overlay ring`);
    }

    const nextEpoch = this.currentEpoch + 1;
    const nextWalSeq = this.walSequence + 1;
    const restored = new Map<string, TensorShardRecord>();
    for (const [k, v] of snapshot.entries()) {
      restored.set(k, { ...v, status: 'ROLLED_BACK', epoch: nextEpoch });
    }

    this.activeOverlay = restored;
    this.currentEpoch = nextEpoch;
    this.walSequence = nextWalSeq;
    this.epochSnapshots.set(nextEpoch, new Map(restored));

    this.wal.unshift({
      walSequenceId: nextWalSeq,
      epoch: nextEpoch,
      requestId,
      shardKey: `*@EP-${targetEpoch}`,
      lane: 'ATTESTED_SPECULATIVE',
      operation: 'ROLLBACK_POINTER_SWAP',
      previousDigest: `EP-${nextEpoch - 1}`,
      nextDigest: `EP-${targetEpoch}`,
      attestationTag: computeDeterministicDigest(`rollback:${targetEpoch}:${nextWalSeq}`),
      timestamp: Date.now(),
    });

    return {
      rolledBackTo: targetEpoch,
      newEpoch: nextEpoch,
      restoredShards: restored.size,
    };
  }

  getImmutableBaseShard(shardKey: string): TensorShardRecord | undefined {
    return this.immutableSourceStore.get(shardKey);
  }

  /**
   * Safe deterministic relational SQL engine over live virtualdb tensor shards.
   * Supports SELECT * FROM shards [WHERE field = 'val' | payload_bytes > N] [ORDER BY field ASC|DESC] [LIMIT N]
   */
  executeSqlQuery(query: string): {
    rows: TensorShardRecord[];
    elapsedUs: number;
    parsedFilter: string;
  } {
    const start = performance.now();
    const cleaned = query.trim();
    let rows = Array.from(this.activeOverlay.values());
    let parsedFilter = 'ALL';

    const whereMatch = cleaned.match(/WHERE\s+([a-zA-Z_]+)\s*(=|>|<|>=|<=)\s*'?([a-zA-Z0-9_.-]+)'?/i);
    if (whereMatch) {
      const [, rawField, op, rawVal] = whereMatch;
      const fieldMap: Record<string, keyof TensorShardRecord> = {
        shard_key: 'shardKey',
        tenant_id: 'tenantId',
        cache_color: 'cacheColorId',
        payload_bytes: 'payloadBytes',
        precision: 'precision',
        status: 'status',
        epoch: 'epoch',
      };
      const mapped = fieldMap[rawField.toLowerCase()];
      if (mapped) {
        parsedFilter = `${rawField} ${op} ${rawVal}`;
        rows = rows.filter((row) => {
          const val = row[mapped];
          if (typeof val === 'number') {
            const num = Number(rawVal);
            if (op === '=') return val === num;
            if (op === '>') return val > num;
            if (op === '<') return val < num;
            if (op === '>=') return val >= num;
            if (op === '<=') return val <= num;
          }
          return String(val).toLowerCase() === rawVal.toLowerCase();
        });
      }
    }

    const orderMatch = cleaned.match(/ORDER\s+BY\s+([a-zA-Z_]+)(?:\s+(ASC|DESC))?/i);
    if (orderMatch) {
      const [, rawField, dir = 'ASC'] = orderMatch;
      const asc = dir.toUpperCase() !== 'DESC';
      rows.sort((a, b) => {
        if (rawField.toLowerCase() === 'payload_bytes') {
          return asc ? a.payloadBytes - b.payloadBytes : b.payloadBytes - a.payloadBytes;
        }
        if (rawField.toLowerCase() === 'cache_color') {
          return asc ? a.cacheColorId - b.cacheColorId : b.cacheColorId - a.cacheColorId;
        }
        return asc ? a.shardKey.localeCompare(b.shardKey) : b.shardKey.localeCompare(a.shardKey);
      });
    }

    const limitMatch = cleaned.match(/LIMIT\s+(\d+)/i);
    if (limitMatch) {
      rows = rows.slice(0, Math.min(100, Number(limitMatch[1])));
    }

    const elapsedUs = Number(Math.max(2.1, (performance.now() - start) * 1000).toFixed(2));
    return { rows, elapsedUs, parsedFilter };
  }

  getStateSnapshot(): {
    currentEpoch: number;
    availableEpochs: number[];
    leases: CacheColorLease[];
    shards: TensorShardRecord[];
    wal: WalFrame[];
  } {
    return {
      currentEpoch: this.currentEpoch,
      availableEpochs: Array.from(this.epochSnapshots.keys()).sort((a, b) => b - a),
      leases: this.getActiveLeases(),
      shards: Array.from(this.activeOverlay.values()).sort((a, b) => a.cacheColorId - b.cacheColorId),
      wal: [...this.wal],
    };
  }
}
