//! Day-1 Gravity V3+V4 Native Core Spine (`veklom-core`)
//! Implements:
//! - `#[repr(C, align(64))] ArefRingSlot` matching TypeScript `ArefRingBridge` SharedArrayBuffer layout
//! - `SourceStore`: 2 MB-aligned (HugePage-ready) immutable arena with cache-color stride math
//! - `RealitySink`: Append-only WAL for Attested Lane mutations
//! - `Overlay`: Atomic generation swap gated on `verified == 1` (`falsificationSuite`)

use std::alloc::{alloc_zeroed, dealloc, Layout};
use std::ptr::NonNull;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};

/// Execution lane enforced by Layer 3 governor.ts
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum Lane {
    /// Pre-verified, cache-pinned deterministic execution (no per-read crypto/WAL)
    Fast = 0,
    /// Untrusted WebMCP payloads, mutations, or speculative branches (WAL + audit)
    Attested = 1,
}

/// Target hardware backend
#[repr(u8)]
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum BackendTarget {
    CpuSimd = 0,     // AVX-512 / AVX2 via cappoEngine
    SrIovVulkan = 1, // Hardware SR-IOV VF + Vulkan/SPIR-V
    ClusterPrimaPrp = 2,
    Phase2PimCim = 3,
    Phase2PbitSmtj = 4,
}

/// 64-byte cache-line-aligned Tawa aref<T> ring slot.
/// Shared directly across mmap / SharedArrayBuffer with zero copies.
#[repr(C, align(64))]
pub struct ArefRingSlot {
    /// 1 = slot empty (producer may write), 0 = occupied
    pub empty: AtomicU32,
    /// 1 = slot full (consumer may borrow), 0 = empty/borrowed
    pub full: AtomicU32,
    /// Iteration-parity bit to prevent multi-buffering wraparound deadlocks
    pub parity: AtomicU32,
    /// Packed flags: [0..7]=Lane, [8..15]=BackendTarget, [16..23]=CacheColor
    pub flags: u32,
    /// Byte offset into SourceStore / Overlay arena
    pub arena_offset: u64,
    /// Payload length in bytes
    pub payload_bytes: u64,
    /// Kernel / task ID for WAL & falsification tracking
    pub task_id: u64,
    /// Sequence / generation counter for atomic overlay swap
    pub generation: u64,
    /// Explicit padding to exactly 64 bytes (1 cache line)
    pub _pad: [u64; 2],
}

const _: () = assert!(std::mem::size_of::<ArefRingSlot>() == 64);

impl ArefRingSlot {
    pub const fn new_empty() -> Self {
        Self {
            empty: AtomicU32::new(1),
            full: AtomicU32::new(0),
            parity: AtomicU32::new(0),
            flags: 0,
            arena_offset: 0,
            payload_bytes: 0,
            task_id: 0,
            generation: 0,
            _pad: [0; 2],
        }
    }

    /// Producer: wait for E == 1, write descriptor, flip F = 1, E = 0 (release).
    pub fn put(
        &self,
        lane: Lane,
        target: BackendTarget,
        cache_color: u8,
        arena_offset: u64,
        payload_bytes: u64,
        task_id: u64,
        generation: u64,
    ) -> bool {
        if self.empty.load(Ordering::Acquire) != 1 {
            return false;
        }
        unsafe {
            let slot_ptr = self as *const Self as *mut Self;
            (*slot_ptr).flags =
                (lane as u32) | ((target as u32) << 8) | ((cache_color as u32) << 16);
            (*slot_ptr).arena_offset = arena_offset;
            (*slot_ptr).payload_bytes = payload_bytes;
            (*slot_ptr).task_id = task_id;
            (*slot_ptr).generation = generation;
        }
        self.empty.store(0, Ordering::Release);
        self.full.store(1, Ordering::Release);
        true
    }

    /// Consumer: wait for F == 1, transition to borrowed state (F = 0, E = 0).
    pub fn get(&self) -> Option<(Lane, BackendTarget, u8, u64, u64, u64)> {
        if self.full.load(Ordering::Acquire) != 1 {
            return None;
        }
        self.full.store(0, Ordering::Release);
        let lane = if (self.flags & 0xFF) == 0 {
            Lane::Fast
        } else {
            Lane::Attested
        };
        let target = match (self.flags >> 8) & 0xFF {
            0 => BackendTarget::CpuSimd,
            1 => BackendTarget::SrIovVulkan,
            2 => BackendTarget::ClusterPrimaPrp,
            3 => BackendTarget::Phase2PimCim,
            _ => BackendTarget::Phase2PbitSmtj,
        };
        let color = ((self.flags >> 16) & 0xFF) as u8;
        Some((
            lane,
            target,
            color,
            self.arena_offset,
            self.payload_bytes,
            self.task_id,
        ))
    }

    /// Consumer: signal completion, flip parity, restore E = 1 for producer reuse.
    pub fn consumed(&self) {
        self.parity.fetch_xor(1, Ordering::AcqRel);
        self.empty.store(1, Ordering::Release);
    }
}

/// Immutable base tensor/data arena backed by 2 MB-aligned (HugePage-ready) memory.
pub struct SourceStore {
    ptr: NonNull<u8>,
    layout: Layout,
    stride: usize,
    color_step: usize,
}

impl SourceStore {
    /// Allocate a 2 MB-aligned arena (ready for madvise(MADV_HUGEPAGE) / mmap).
    pub fn new(bytes: usize, stride: usize, color_step: usize) -> Self {
        let layout = Layout::from_size_align(bytes, 2 * 1024 * 1024).expect("valid layout");
        let raw = unsafe { alloc_zeroed(layout) };
        let ptr = NonNull::new(raw).expect("arena allocation failed");
        Self {
            ptr,
            layout,
            stride,
            color_step,
        }
    }

    /// Cache-colored physical offset: A_phys = (V_off * S_stride) + (C_k * S_color_step)
    #[inline(always)]
    pub fn colored_offset(&self, v_off: usize, cache_color: u8) -> usize {
        (v_off * self.stride) + ((cache_color as usize) * self.color_step)
    }

    pub fn base_ptr(&self) -> *const u8 {
        self.ptr.as_ptr()
    }
}

impl Drop for SourceStore {
    fn drop(&mut self) {
        unsafe { dealloc(self.ptr.as_ptr(), self.layout) };
    }
}

/// Append-only WAL entry for Attested Lane mutations.
#[repr(C)]
#[derive(Copy, Clone)]
pub struct WalEntry {
    pub task_id: u64,
    pub delta_offset: u64,
    pub delta_bytes: u64,
    pub verified: u8,
}

pub struct RealitySink {
    wal: Vec<WalEntry>,
}

impl RealitySink {
    pub fn new(capacity: usize) -> Self {
        Self {
            wal: Vec::with_capacity(capacity),
        }
    }

    pub fn append(&mut self, entry: WalEntry) {
        self.wal.push(entry);
    }

    pub fn len(&self) -> usize {
        self.wal.len()
    }
}

/// Non-destructive delta overlay with atomic generation swap (Gate Before Commit).
pub struct Overlay {
    active_gen: AtomicU64,
}

impl Overlay {
    pub fn new() -> Self {
        Self {
            active_gen: AtomicU64::new(0),
        }
    }

    /// Only commits after falsificationSuite clears the WAL entry.
    pub fn commit_if_verified(&self, entry: &WalEntry) -> Option<u64> {
        if entry.verified != 1 {
            return None;
        }
        Some(self.active_gen.fetch_add(1, Ordering::AcqRel) + 1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_slot_alignment_and_roundtrip() {
        assert_eq!(std::mem::size_of::<ArefRingSlot>(), 64);
        assert_eq!(std::mem::align_of::<ArefRingSlot>(), 64);
        let slot = ArefRingSlot::new_empty();
        assert!(slot.put(Lane::Fast, BackendTarget::CpuSimd, 3, 4096, 65536, 99, 1));
        assert!(!slot.put(Lane::Fast, BackendTarget::CpuSimd, 3, 4096, 65536, 100, 2));
        let popped = slot.get().expect("slot full");
        assert_eq!(popped.0, Lane::Fast);
        assert_eq!(popped.2, 3);
        slot.consumed();
        assert_eq!(slot.parity.load(Ordering::Acquire), 1);
    }

    #[test]
    fn test_overlay_gate_before_commit() {
        let overlay = Overlay::new();
        let unverified = WalEntry { task_id: 1, delta_offset: 0, delta_bytes: 64, verified: 0 };
        assert_eq!(overlay.commit_if_verified(&unverified), None);
        let verified = WalEntry { task_id: 2, delta_offset: 64, delta_bytes: 64, verified: 1 };
        assert_eq!(overlay.commit_if_verified(&verified), Some(1));
    }
}
