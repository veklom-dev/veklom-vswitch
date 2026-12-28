// RCPT-1410 Hardware-Aligned 64-Byte Cache-Line Seqlock SharedArrayBuffer + Epoch-Fenced E-Stop (HTTP 423)
// Offset 0x00 (Cache Line 0): Int32 atomic sequence counter S (4 bytes) + 60 bytes zero-padding
// Offset 0x40 (Slot 0): BigInt64 timestamp (8B) + 6 Float64 telemetry values (48B) + 8B pad = 64B
// Offset 0x80 (Slot 1): BigInt64 timestamp (8B) + 6 Float64 telemetry values (48B) + 8B pad = 64B

export const SEQLOCK_BUFFER_BYTES = 192; // 3 x 64-byte cache lines
const SLOT_0_OFFSET = 64;
const SLOT_1_OFFSET = 128;

export interface SeqlockFrame {
  seq: number;
  timestampNs: bigint;
  values: [number, number, number, number, number, number];
}

export class SeqlockTelemetryBuffer {
  public readonly sab: SharedArrayBuffer;
  private readonly seqView: Int32Array;
  private readonly view: DataView;

  constructor(existingSab?: SharedArrayBuffer) {
    this.sab = existingSab ?? new SharedArrayBuffer(SEQLOCK_BUFFER_BYTES);
    this.seqView = new Int32Array(this.sab, 0, 1);
    this.view = new DataView(this.sab);
  }

  /** Producer write: S -> odd (2k+1), write inactive slot, S -> even (2k+2) */
  public write(timestampNs: bigint, values: [number, number, number, number, number, number]): number {
    const current = Atomics.load(this.seqView, 0);
    const oddSeq = current + 1;
    Atomics.store(this.seqView, 0, oddSeq);

    const slotIdx = ((current >>> 1) & 1);
    const base = slotIdx === 0 ? SLOT_0_OFFSET : SLOT_1_OFFSET;
    this.view.setBigInt64(base, timestampNs, true);
    for (let i = 0; i < 6; i++) {
      this.view.setFloat64(base + 8 + i * 8, values[i], true);
    }

    const evenSeq = oddSeq + 1;
    Atomics.store(this.seqView, 0, evenSeq);
    return evenSeq;
  }

  /** Lock-free optimistic reader: retries if S1 is odd or S1 !== S2 (0% tearing) */
  public read(maxRetries = 16): SeqlockFrame | null {
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const s1 = Atomics.load(this.seqView, 0);
      if ((s1 & 1) === 1 || s1 === 0) continue;

      const lastWrittenSlot = (((s1 - 2) >>> 1) & 1);
      const base = lastWrittenSlot === 0 ? SLOT_0_OFFSET : SLOT_1_OFFSET;
      const timestampNs = this.view.getBigInt64(base, true);
      const values: [number, number, number, number, number, number] = [
        this.view.getFloat64(base + 8, true),
        this.view.getFloat64(base + 16, true),
        this.view.getFloat64(base + 24, true),
        this.view.getFloat64(base + 32, true),
        this.view.getFloat64(base + 40, true),
        this.view.getFloat64(base + 48, true),
      ];

      const s2 = Atomics.load(this.seqView, 0);
      if (s1 === s2) {
        return { seq: s1, timestampNs, values };
      }
    }
    return null;
  }
}

export interface EpochEStopRecord {
  systemEpoch: number;
  latched: boolean;
  lastIdempotencyKey: string | null;
  lastUpdatedAt: string;
}

/**
 * Authoritative Epoch-Fenced E-Stop Gate:
 * Validity(E_cmd) = ACCEPT if E_cmd > E_sys, else REJECT (HTTP 423 Locked).
 */
export class EpochFencedEStop {
  private systemEpoch = 0;
  private latched = false;
  private lastIdempotencyKey: string | null = null;
  private lastUpdatedAt = new Date().toISOString();
  private readonly seenKeys = new Set<string>();

  public getStatus(): EpochEStopRecord {
    return {
      systemEpoch: this.systemEpoch,
      latched: this.latched,
      lastIdempotencyKey: this.lastIdempotencyKey,
      lastUpdatedAt: this.lastUpdatedAt,
    };
  }

  public submitCommand(
    cmdEpoch: number,
    latch: boolean,
    idempotencyKey: string
  ): { accepted: boolean; httpStatus: 200 | 423; reason: string; state: EpochEStopRecord } {
    if (!Number.isInteger(cmdEpoch) || cmdEpoch <= this.systemEpoch) {
      return {
        accepted: false,
        httpStatus: 423,
        reason: `FAIL_CLOSED_STALE_EPOCH: E_cmd (${cmdEpoch}) <= E_sys (${this.systemEpoch}).`,
        state: this.getStatus(),
      };
    }
    if (!idempotencyKey || this.seenKeys.has(idempotencyKey)) {
      return {
        accepted: false,
        httpStatus: 423,
        reason: "FAIL_CLOSED_REPLAY: Duplicate or missing idempotency key.",
        state: this.getStatus(),
      };
    }

    this.systemEpoch = cmdEpoch;
    this.latched = latch;
    this.lastIdempotencyKey = idempotencyKey;
    this.lastUpdatedAt = new Date().toISOString();
    this.seenKeys.add(idempotencyKey);

    return {
      accepted: true,
      httpStatus: 200,
      reason: latch ? "E_STOP_LATCHED" : "E_STOP_RELEASED",
      state: this.getStatus(),
    };
  }
}

export const defaultEpochEStop = new EpochFencedEStop();
