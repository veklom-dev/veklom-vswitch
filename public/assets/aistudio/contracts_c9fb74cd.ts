/**
 * Day-1 Gravity V3+V4 Unified Virtual GPU ABI & System Contracts
 * Shared across Layer 1 (virtualdb), Layer 2 (vchip/siliconEngine),
 * Layer 3 (raftslab/governor/busStateMachine/rsiEngine), and Layer 4 (UI).
 */

export type ExecutionLane = 'FAST_DETERMINISTIC' | 'ATTESTED_SPECULATIVE';

export type BackendTarget =
  | 'CPU_SIMD_AVX512'
  | 'CPU_SIMD_AVX2'
  | 'GPU_SRIOV_VULKAN'
  | 'CLUSTER_PRIMA_PRP'
  | 'PHASE2_PIM_CIM'
  | 'PHASE2_PBIT_SMTJ';

export type PrecisionDialect = 'FP64' | 'FP32' | 'BF16' | 'FP8_E4M3' | 'FP4_UE5M3';

export type SwitchboardPreset = 'all-private' | 'hybrid-smart' | 'cloud-surge';

export type BusRailId = 'sec' | 'vchip' | 'vdb' | 'vgpu';

export type BusLifecycleState =
  | 'BLUEPRINT'
  | 'PENDING'
  | 'VERIFIED'
  | 'FALSIFIED_SAFE'
  | 'SEALED_GOLD'
  | 'FAULT';

export interface CacheColorLease {
  readonly leaseId: string;
  readonly tenantId: string;
  readonly cacheColorId: number;       // C_k index (0..7) mapped to Intel CAT L3 way bitmask
  readonly catWayMask: number;         // Hardware L3 CAT bitmask (e.g., 0x003, 0x00C)
  readonly hugePageArenaId: number;    // Handle to pinned 2MB / 1GB physical arena
  readonly basePhysOffset: number;     // Aligned Base_addr inside pinned arena (bytes)
  readonly maxBytes: number;           // Hard capacity ceiling (< 6% RAM pressure)
  readonly sriovVfIndex?: number;      // Assigned Intel Xe+ SR-IOV VF if offloaded
  readonly active: boolean;
  readonly acquiredAt: number;
}

export interface KernelDispatchRequest {
  readonly requestId: string;
  readonly kernelId: string;
  readonly workloadClass:
    | 'NETWORK_PACKET_AES'
    | 'REALTIME_DSP_SDR'
    | 'VIRTUALDB_SQL_OVERLAY'
    | 'RAY_TRACING_VOLUME'
    | 'FINANCIAL_MONTE_CARLO'
    | 'RASTER_3D_FIXED_FUNC'
    | 'ATTENTION_PREFILL_FA4'
    | 'MOE_SKEWED_LAYER'
    | 'HOME_CLUSTER_70B';
  readonly trustedOrigin: boolean;
  readonly mutatesState: boolean;
  readonly requiresExactFp64: boolean;
  readonly requiresFixedFunctionGraphics?: boolean;
  readonly payloadBytes: number;
  readonly arithmeticIntensity: number; // FLOP / Byte
  readonly precision: PrecisionDialect;
  readonly lease: CacheColorLease;
  readonly deadlineUs: number;
  readonly concurrentTenants?: number;
  readonly chipletNumaEnabled?: boolean;
}

export type GovernorReasonCode =
  | 'FAST_LANE_CACHE_PINNED'
  | 'OFFLOAD_ABOVE_BOUNDARY_CROSSOVER'
  | 'THERMAL_HEADROOM_IDLING'
  | 'ATTESTED_UNTRUSTED_OR_MUTATION'
  | 'CHIPLET_NUMA_CPU_FALLBACK'
  | 'FIXED_FUNCTION_GRAPHICS_OFFLOAD'
  | 'EXACT_FP64_CMOS_FLOOR'
  | 'CLUSTER_PRP_RING_ROUTED';

export interface GovernorDecision {
  readonly requestId: string;
  readonly lane: ExecutionLane;
  readonly target: BackendTarget;
  readonly enableSpeculation: boolean;
  readonly idleCoreMask: number;
  readonly ringDepthD: number;
  readonly estimatedLatencyUs: number;
  readonly effectiveTflops: number;
  readonly energyIndex: number;
  readonly sloMet: boolean;
  readonly sfuStallPct: number;
  readonly reasonCode: GovernorReasonCode;
}

export interface ArefRingSlot<T = unknown> {
  slotIndex: number;
  emptyFlag: 0 | 1;          // E: 1 when producer may write
  fullFlag: 0 | 1;           // F: 1 when consumer may borrow (F=0, E=0 while borrowed)
  iterationParity: 0 | 1;    // Prevents circular-wait deadlock across ring wraps
  laneCode: 0 | 1;           // 0 = FAST_DETERMINISTIC, 1 = ATTESTED_SPECULATIVE
  arenaId: number;
  byteOffset: number;
  byteLength: number;
  walSequenceId: number;
  payload?: T;
}

export interface OverlayCommitReceipt {
  readonly requestId: string;
  readonly lane: ExecutionLane;
  readonly walSequenceId: number;
  readonly attestationDigestHex: string;
  readonly falsificationPassed: boolean;
  readonly committedEpoch: number;
  readonly elapsedUs: number;
  readonly deltaKey: string;
  readonly previousValueHash: string;
  readonly nextValueHash: string;
}

export interface SiliconCompilerParams {
  version: number;
  ringDepthD: number;                   // Tawa aref<T> cyclic ring depth (2..16)
  tileSizeKB: number;                   // L1/L2-resident tile size (16..256 KB)
  fmaPolyOrder: 2 | 3 | 4;              // Sollya FMA polynomial order for 2^x SFU bypass
  conditionalSoftmaxRescale: boolean;   // Eliminates ~90% redundant vector rescaling
  ue5m3RefreshIntervalD: number;        // Periodic sample-and-hold interval (D=25..100)
  crossoverFlopRatio: number;           // Tunable offload boundary multiplier (0.75..1.35)
  speculationThermalFloorPct: number;   // Dark Silicon floor (15..35%)
  weaveCommSmCap: number;               // Max SMs allocated to comm overlap (8..48 of 132)
  simdVectorWidthBits: 256 | 512;       // AVX2 vs AVX-512 gang width
  linearizedLut1D: boolean;             // 1D linearized LUTs + fmaxf/fminf clipping
}

export interface TelemetrySample {
  readonly timestamp: number;
  readonly requestId: string;
  readonly workloadClass: KernelDispatchRequest['workloadClass'];
  readonly payloadBytes: number;
  readonly arithmeticIntensity: number;
  readonly target: BackendTarget;
  readonly lane: ExecutionLane;
  readonly latencyUs: number;
  readonly deadlineUs: number;
  readonly sloMet: boolean;
  readonly effectiveTflops: number;
  readonly thermalHeadroomPct: number;
  readonly sfuStallPct: number;
  readonly chipletNumaActive: boolean;
  readonly energyIndex: number;
}

export interface FalsificationCheck {
  readonly id: string;
  readonly name: string;
  readonly passed: boolean;
  readonly detail: string;
}

export interface FalsificationReport {
  readonly passed: boolean;
  readonly checkedAt: number;
  readonly checks: FalsificationCheck[];
}

export interface RsiTuningProposal {
  readonly proposalId: string;
  readonly createdAt: number;
  readonly triggerReason: string;
  readonly observedBottleneck:
    | 'SFU_SOFTMAX_STALL'
    | 'THERMAL_THROTTLE_PRESSURE'
    | 'RING_BUFFER_STARVATION'
    | 'OFFLOAD_CROSSOVER_DRIFT'
    | 'MOE_TAIL_STALL'
    | 'NOMINAL_MICRO_OPTIMIZATION';
  readonly baselineParams: SiliconCompilerParams;
  readonly candidateParams: SiliconCompilerParams;
  readonly predictedThroughputGainPct: number;
  readonly predictedLatencyDeltaPct: number;
  readonly predictedEnergyDeltaPct: number;
  readonly falsification: FalsificationReport;
  readonly verifiedReplayGainPct: number;
  readonly status: 'PROPOSED' | 'APPLIED' | 'REJECTED' | 'ROLLED_BACK';
  readonly rationale: string;
  readonly aiDeepAnalysis?: string;
}

export interface BusRailState {
  readonly id: BusRailId;
  readonly label: string;
  readonly mode: string;
  readonly colorHex: string;
  readonly lifecycle: BusLifecycleState;
  readonly latencyUs: number;
  readonly throughputGbps: number;
  readonly merkleHash: string;
  readonly faultMessage?: string;
  readonly suggestedFixPillar?: string;
  readonly lastTransitionAt: number;
}

export interface SiliconTileState {
  readonly id: number; // 0..15 (0..7 West CPU, 8..15 East GPU)
  readonly side: 'west-cpu' | 'east-gpu';
  readonly label: string;
  readonly active: boolean;
  readonly health: 'NOMINAL' | 'WARM' | 'DEGRADED' | 'ISOLATED';
  readonly utilizationPct: number;
  readonly tempC: number;
  readonly cacheColorId: number;
  readonly catWayMaskHex: string;
  readonly sriovVf?: string;
}

export interface ControlRegisters {
  readonly CR0: '0x01' | '0x02' | '0x03'; // 0x01 Local Air-Gap, 0x02 Cloud Burst, 0x03 Hybrid Split
  readonly CR0Label: string;
  readonly CR1: '0xF001' | '0xF0B2';      // 0xF001 Kernel Socket Lock, 0xF0B2 Blinded Egress Fence
  readonly CR1Label: string;
  readonly CR2: string;                   // 8-byte hex ephemeral session nonce / ML-KEM salt
  readonly CR3: string;                   // 32-byte Merkle root hex of active read-only shard
  readonly CR4: number;                   // Monotonic Epoch Clock (EP-1040+)
  readonly lamportRoot: string;           // S_k = SHA-256(S_{k-1} || SHA-256(Receipt_k))
  readonly wireDeltaBytes: number;        // Strictly 23 bytes
  readonly equivalentJsonBytes: number;   // ~1,029 bytes
  readonly compressionRatio: number;      // ~44.7x
}

export interface ActionLockPredicates {
  policyAllows: boolean;
  leaseValid: boolean;
  fenceAccepted: boolean;
  verificationPasses: boolean;
  requiredApprovalPresent: boolean;
}

export interface SwitchboardState {
  preset: SwitchboardPreset;
  cpuAllocationPct: number; // 0..100
  thermalHeadroomPct: number; // 0..100
  chipletNumaPenalty: boolean;
  estopEngaged: boolean;
  estopReason: string | null;
  predicates: ActionLockPredicates;
  registers: ControlRegisters;
  rails: Record<BusRailId, BusRailState>;
  tiles: SiliconTileState[];
}

export interface AuditLogRecord {
  readonly id: number;
  readonly epoch: number;
  readonly timestamp: string;
  readonly actorEmail: string;
  readonly actorRole: 'Admin' | 'Operator' | 'Auditor' | 'System';
  readonly action: string;
  readonly resource: string;
  readonly status: 'VERIFIED' | 'FENCED_ESTOP' | 'APPLIED' | 'ROLLED_BACK' | 'DENIED';
  readonly summary: string;
  readonly lamportHash: string;
  readonly prevLamportHash: string;
  readonly encryptedPayloadIv?: string;
  readonly encryptedPayloadTag?: string;
}

/**
 * Verified benchmark matrices from the V3+V4 Master Blueprint & Attached Charts
 */
export const MULTI_WORKLOAD_BENCHMARKS = [
  {
    workload: 'Network Packet + AES-GCM',
    payloadLabel: '32 KB · 8 tenants',
    payloadBytes: 32 * 1024,
    discreteGpuUs: 1200.3,
    v1OriginalUs: 13.0,
    v2HybridUs: 11.8,
    v3MonolithicUs: 11.8,
    v3ChipletNumaUs: 11.8,
    routingDecision: 'CPU (virtualdb + cappoEngine)',
    group: 'system',
  },
  {
    workload: 'Real-Time DSP / SDR',
    payloadLabel: '64 KB · 4 tenants',
    payloadBytes: 64 * 1024,
    discreteGpuUs: 1200.6,
    v1OriginalUs: 13.4,
    v2HybridUs: 12.5,
    v3MonolithicUs: 12.5,
    v3ChipletNumaUs: 12.5,
    routingDecision: 'CPU (RTF 0.89 vs 1.15 GPU)',
    group: 'system',
  },
  {
    workload: 'VirtualDB SQL Overlay',
    payloadLabel: '256 KB · 8 tenants',
    payloadBytes: 256 * 1024,
    discreteGpuUs: 1202.6,
    v1OriginalUs: 20.0,
    v2HybridUs: 16.7,
    v3MonolithicUs: 16.7,
    v3ChipletNumaUs: 16.7,
    routingDecision: 'CPU (virtualdb L3 CAT)',
    group: 'system',
  },
  {
    workload: 'Ray Tracing / Volume',
    payloadLabel: '2 MB · 4 tenants',
    payloadBytes: 2 * 1024 * 1024,
    discreteGpuUs: 1224.8,
    v1OriginalUs: 113.1,
    v2HybridUs: 102.6,
    v3MonolithicUs: 102.6,
    v3ChipletNumaUs: 102.6,
    routingDecision: 'CPU (ISPC SPMD-on-SIMD)',
    group: 'system',
  },
  {
    workload: 'Financial / Sci Monte Carlo',
    payloadLabel: '8 MB · 8 tenants',
    payloadBytes: 8 * 1024 * 1024,
    discreteGpuUs: 1459.3,
    v1OriginalUs: 1449.5,
    v2HybridUs: 944.2,
    v3MonolithicUs: 944.2,
    v3ChipletNumaUs: 944.2,
    routingDecision: 'CPU (beats 1,200 µs PCIe tax)',
    group: 'dense',
  },
  {
    workload: '3D Rasterization Fixed-Func',
    payloadLabel: '16 MB · 4 tenants',
    payloadBytes: 16 * 1024 * 1024,
    discreteGpuUs: 1264.8,
    v1OriginalUs: 1641.8,
    v2HybridUs: 1328.1,
    v3MonolithicUs: 1266.3,
    v3ChipletNumaUs: 1328.1,
    routingDecision: 'HW Offload (Monolithic) / CPU Fallback (Chiplet)',
    group: 'dense',
  },
] as const;

export const UNIFIED_V3_V4_BENCHMARKS = [
  {
    workload: '70B Home Cluster (Prima.cpp)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.0,
    ultimateUnifiedSpeedup: 15.01,
    fullV4Speedup: 15.01,
    prevEnergyPct: 100,
    ultimateEnergyPct: 19,
    fullV4EnergyPct: 19,
    driver: 'Eliminates mmap thrashing (10,120 -> 674 ms/tok)',
  },
  {
    workload: 'MoE Skewed Layer (Weave+MegaFlux)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.15,
    ultimateUnifiedSpeedup: 2.89,
    fullV4Speedup: 3.15,
    prevEnergyPct: 88,
    ultimateEnergyPct: 46,
    fullV4EnergyPct: 36,
    driver: 'Runtime SM role-switching (91.3% SM Active)',
  },
  {
    workload: 'AI Agent Loop (800 micro + 20 heavy)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.86,
    ultimateUnifiedSpeedup: 2.15,
    fullV4Speedup: 4.22,
    prevEnergyPct: 54,
    ultimateEnergyPct: 48,
    fullV4EnergyPct: 24,
    driver: 'Fast Lane 12 µs + SR-IOV + FMA poly + UE5M3',
  },
  {
    workload: 'Attention Prefill (FA4 + UE5M3)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.35,
    ultimateUnifiedSpeedup: 1.92,
    fullV4Speedup: 2.45,
    prevEnergyPct: 72,
    ultimateEnergyPct: 58,
    fullV4EnergyPct: 38,
    driver: 'Breaks MUFU.EX2 wall via Sollya FMA polynomials',
  },
  {
    workload: 'Real-Time 6G SDR (112x64 OTFS)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.80,
    ultimateUnifiedSpeedup: 1.80,
    fullV4Speedup: 2.05,
    prevEnergyPct: 56,
    ultimateEnergyPct: 56,
    fullV4EnergyPct: 42,
    driver: '1D LUTs (3.85x) + fmaxf/fminf clipping (RTF 0.89)',
  },
  {
    workload: 'Long-Context Decode (DOPS/LongSight)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.29,
    ultimateUnifiedSpeedup: 1.54,
    fullV4Speedup: 2.75,
    prevEnergyPct: 76,
    ultimateEnergyPct: 64,
    fullV4EnergyPct: 28,
    driver: 'DOPS Bifocal + WLA; V4 adds -90.6% KV BW PIM',
  },
  {
    workload: 'Strict SQL / Exact FP64 (256 KB)',
    v3Baseline: 1.0,
    prevUnifiedSpeedup: 1.18,
    ultimateUnifiedSpeedup: 1.18,
    fullV4Speedup: 1.18,
    prevEnergyPct: 86,
    ultimateEnergyPct: 86,
    fullV4EnergyPct: 86,
    driver: 'Exact deterministic CMOS floor via Teal + virtualdb',
  },
] as const;

export const TDP_WARP_SCALING = [
  { warps: 1, v1: 0.14, v2: 0.15, v3: 0.16, sloDiscrete: 95.0, sloV1: 99.4, sloV2: 99.4, sloV3: 99.5 },
  { warps: 2, v1: 0.27, v2: 0.30, v3: 0.32, sloDiscrete: 90.4, sloV1: 99.3, sloV2: 99.4, sloV3: 99.5 },
  { warps: 4, v1: 0.54, v2: 0.58, v3: 0.88, sloDiscrete: 81.6, sloV1: 99.2, sloV2: 99.4, sloV3: 99.5 },
  { warps: 6, v1: 0.50, v2: 0.58, v3: 1.77, sloDiscrete: 72.9, sloV1: 99.0, sloV2: 99.3, sloV3: 99.4 },
  { warps: 8, v1: 0.38, v2: 0.57, v3: 2.66, sloDiscrete: 64.2, sloV1: 98.7, sloV2: 99.1, sloV3: 99.3 },
  { warps: 12, v1: 0.26, v2: 0.53, v3: 2.66, sloDiscrete: 46.7, sloV1: 83.4, sloV2: 93.2, sloV3: 97.9 },
  { warps: 16, v1: 0.20, v2: 0.49, v3: 2.66, sloDiscrete: 35.1, sloV1: 68.2, sloV2: 87.7, sloV3: 96.3 },
] as const;
