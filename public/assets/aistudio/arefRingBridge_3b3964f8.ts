/**
 * Zero-GC Lock-Free SharedArrayBuffer Bridge (src/engine/arefRingBridge.ts)
 * Matches Rust `#[repr(C, align(64))] ArefRingSlot` byte-for-byte (64 bytes = 16 x u32):
 *   byte  0..3  (u32[0]):  empty (AtomicU32: 1 = producer may write, 0 = occupied)
 *   byte  4..7  (u32[1]):  full  (AtomicU32: 1 = consumer may borrow, 0 = empty/borrowed)
 *   byte  8..11 (u32[2]):  parity (AtomicU32: toggled via Atomics.xor on consumed())
 *   byte 12..15 (u32[3]):  flags ([0..7]=Lane, [8..15]=BackendTarget, [16..23]=CacheColor)
 *   byte 16..23 (u64[2]):  arena_offset (u64)
 *   byte 24..31 (u64[3]):  payload_bytes (u64)
 *   byte 32..39 (u64[4]):  task_id (u64)
 *   byte 40..47 (u64[5]):  generation (u64)
 *   byte 48..63 (u64[6..7]): cache-line padding to 64 bytes
 */

export enum RingLane {
  Fast = 0,
  Attested = 1,
}

export enum RingBackendTarget {
  CpuSimd = 0,
  SrIovVulkan = 1,
  ClusterPrimaPrp = 2,
  Phase2PimCim = 3,
  Phase2PbitSmtj = 4,
}

export const AREF_SLOT_BYTES = 64;
const SLOT_WORDS_U32 = 16;
const OFF_EMPTY = 0;
const OFF_FULL = 1;
const OFF_PARITY = 2;
const OFF_FLAGS = 3;
const OFF_ARENA_U64 = 2;
const OFF_BYTES_U64 = 3;
const OFF_TASK_U64 = 4;
const OFF_GEN_U64 = 5;

export interface ConsumedArefDescriptor {
  readonly slotIndex: number;
  readonly lane: RingLane;
  readonly target: RingBackendTarget;
  readonly cacheColor: number;
  readonly arenaOffset: bigint;
  readonly payloadBytes: number;
  readonly taskId: bigint;
  readonly generation: bigint;
  readonly parity: 0 | 1;
}

export class ArefRingBridge {
  private readonly sharedBuffer: SharedArrayBuffer;
  private readonly u32: Uint32Array;
  private readonly u64: BigUint64Array;
  private readonly u8: Uint8Array;
  private readonly mask: number;
  private producerHead = 0;
  private consumerTail = 0;
  private generation = 1n;
  private totalPuts = 0;
  private totalConsumed = 0;

  constructor(readonly slotCountPow2: number, existingBuffer?: SharedArrayBuffer) {
    if (slotCountPow2 < 2 || (slotCountPow2 & (slotCountPow2 - 1)) !== 0) {
      throw new RangeError(`slotCountPow2 must be a power of 2 >= 2, got ${slotCountPow2}`);
    }
    const byteLength = slotCountPow2 * AREF_SLOT_BYTES;
    this.sharedBuffer = existingBuffer ?? new SharedArrayBuffer(byteLength);
    if (this.sharedBuffer.byteLength < byteLength) {
      throw new RangeError(
        `SharedArrayBuffer too small: need ${byteLength} bytes, got ${this.sharedBuffer.byteLength}`
      );
    }
    this.u32 = new Uint32Array(this.sharedBuffer);
    this.u64 = new BigUint64Array(this.sharedBuffer);
    this.u8 = new Uint8Array(this.sharedBuffer);
    this.mask = slotCountPow2 - 1;

    // Initialize every slot with E = 1, F = 0, parity = 0 if freshly allocated
    if (!existingBuffer) {
      for (let i = 0; i < slotCountPow2; i++) {
        const base32 = i * SLOT_WORDS_U32;
        Atomics.store(this.u32, base32 + OFF_EMPTY, 1);
        Atomics.store(this.u32, base32 + OFF_FULL, 0);
        Atomics.store(this.u32, base32 + OFF_PARITY, 0);
      }
    }
  }

  getBuffer(): SharedArrayBuffer {
    return this.sharedBuffer;
  }

  /** Zero-GC producer push matching Rust ArefRingSlot::put() */
  tryPut(
    lane: RingLane,
    target: RingBackendTarget,
    cacheColor: number,
    arenaOffset: bigint,
    payloadBytes: number,
    taskId: bigint
  ): boolean {
    const slotIdx = this.producerHead & this.mask;
    const base32 = slotIdx * SLOT_WORDS_U32;
    const base64 = base32 >> 1;

    if (Atomics.load(this.u32, base32 + OFF_EMPTY) !== 1) {
      return false; // Ring full — backpressure
    }

    this.u32[base32 + OFF_FLAGS] =
      (lane & 0xff) | ((target & 0xff) << 8) | ((cacheColor & 0xff) << 16);
    this.u64[base64 + OFF_ARENA_U64] = arenaOffset;
    this.u64[base64 + OFF_BYTES_U64] = BigInt(payloadBytes);
    this.u64[base64 + OFF_TASK_U64] = taskId;
    this.u64[base64 + OFF_GEN_U64] = this.generation++;

    Atomics.store(this.u32, base32 + OFF_EMPTY, 0);
    Atomics.store(this.u32, base32 + OFF_FULL, 1);
    this.producerHead++;
    this.totalPuts++;
    return true;
  }

  /** Consumer borrow matching Rust ArefRingSlot::get() (transitions slot to F=0, E=0) */
  tryGet(): ConsumedArefDescriptor | null {
    const slotIdx = this.consumerTail & this.mask;
    const base32 = slotIdx * SLOT_WORDS_U32;
    const base64 = base32 >> 1;

    if (Atomics.load(this.u32, base32 + OFF_FULL) !== 1) {
      return null;
    }

    Atomics.store(this.u32, base32 + OFF_FULL, 0);
    const flags = this.u32[base32 + OFF_FLAGS];
    const lane = (flags & 0xff) as RingLane;
    const target = ((flags >> 8) & 0xff) as RingBackendTarget;
    const cacheColor = (flags >> 16) & 0xff;
    const parity = (Atomics.load(this.u32, base32 + OFF_PARITY) & 1) as 0 | 1;

    return {
      slotIndex: slotIdx,
      lane,
      target,
      cacheColor,
      arenaOffset: this.u64[base64 + OFF_ARENA_U64],
      payloadBytes: Number(this.u64[base64 + OFF_BYTES_U64]),
      taskId: this.u64[base64 + OFF_TASK_U64],
      generation: this.u64[base64 + OFF_GEN_U64],
      parity,
    };
  }

  /** Consumer release matching Rust ArefRingSlot::consumed() (flips parity via Atomics.xor, restores E=1) */
  consumed(slotIndex: number): boolean {
    if (slotIndex < 0 || slotIndex >= this.slotCountPow2) return false;
    const base32 = slotIndex * SLOT_WORDS_U32;
    if (Atomics.load(this.u32, base32 + OFF_EMPTY) === 1 || Atomics.load(this.u32, base32 + OFF_FULL) === 1) {
      return false;
    }
    Atomics.xor(this.u32, base32 + OFF_PARITY, 1);
    Atomics.store(this.u32, base32 + OFF_EMPTY, 1);
    this.consumerTail++;
    this.totalConsumed++;
    return true;
  }

  getSlotHex(slotIndex: number): string {
    const start = (slotIndex & this.mask) * AREF_SLOT_BYTES;
    return Buffer.from(this.u8.subarray(start, start + AREF_SLOT_BYTES)).toString('hex');
  }

  getSnapshot() {
    let occupancy = 0;
    const slots = [];
    for (let i = 0; i < this.slotCountPow2; i++) {
      const base32 = i * SLOT_WORDS_U32;
      const base64 = base32 >> 1;
      const emptyFlag = (Atomics.load(this.u32, base32 + OFF_EMPTY) & 1) as 0 | 1;
      const fullFlag = (Atomics.load(this.u32, base32 + OFF_FULL) & 1) as 0 | 1;
      const iterationParity = (Atomics.load(this.u32, base32 + OFF_PARITY) & 1) as 0 | 1;
      const flags = this.u32[base32 + OFF_FLAGS];
      if (emptyFlag === 0) occupancy++;
      slots.push({
        slotIndex: i,
        emptyFlag,
        fullFlag,
        iterationParity,
        laneCode: (flags & 0xff) as 0 | 1,
        byteLength: Number(this.u64[base64 + OFF_BYTES_U64]),
      });
    }

    const activeSlot = (this.producerHead > 0 ? this.producerHead - 1 : 0) & this.mask;
    return {
      backingMode: 'SharedArrayBuffer+Atomics' as const,
      slotBytes: AREF_SLOT_BYTES,
      depthD: this.slotCountPow2,
      occupancy,
      parity: slots[activeSlot]?.iterationParity ?? (0 as 0 | 1),
      generation: Number(this.generation - 1n),
      totalPuts: this.totalPuts,
      totalConsumed: this.totalConsumed,
      lastSlotHex: this.getSlotHex(activeSlot).slice(0, 48),
      slots,
    };
  }
}
