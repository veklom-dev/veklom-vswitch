/**
 * Unified V-Chip / Virtual GPU ABI & System Contracts
 * Shared across Layer 1 (virtualDb), Layer 2 (siliconEngine + arefRingBridge),
 * Layer 3 (governor + busStateMachine), and Layer 4 (NOC UI & Sovereign CLI).
 */

export type ExecutionLane = "FAST_DETERMINISTIC" | "ATTESTED_SPECULATIVE";

export type BackendTarget =
  | "CPU_SIMD_AVX512"
  | "CPU_SIMD_AVX2"
  | "GPU_SRIOV_VULKAN"
  | "CLUSTER_PRIMA_PRP"
  | "PHASE2_PIM_CIM"
  | "PHASE2_PBIT_SMTJ";

export type PrecisionDialect = "FP64" | "FP32" | "BF16" | "FP8_E4M3" | "FP4_UE5M3";

export type SwitchboardPreset = "all-private" | "hybrid-smart" | "cloud-surge";

export type BusRailId = "sec" | "vchip" | "vdb" | "vgpu";

export type BusLifecycleState =
  | "BLUEPRINT"
  | "PENDING"
  | "VERIFIED"
  | "FALSIFIED_SAFE"
  | "SEALED_GOLD"
  | "FAULT";

export interface CacheColorLease {
  readonly leaseId: string;
  readonly tenantId: string;
  readonly cacheColorId: number;
  readonly catWayMask: number;
  readonly hugePageArenaId: number;
  readonly basePhysOffset: number;
  readonly maxBytes: number;
  readonly sriovVfIndex?: number;
  readonly active: boolean;
  readonly acquiredAt: number;
}

export type WorkloadClass =
  | "NETWORK_PACKET_AES"
  | "REALTIME_DSP_SDR"
  | "VIRTUALDB_SQL_OVERLAY"
  | "RAY_TRACING_VOLUME"
  | "FINANCIAL_MONTE_CARLO"
  | "RASTER_3D_FIXED_FUNC"
  | "ATTENTION_PREFILL_FA4"
  | "MOE_SKEWED_LAYER"
  | "HOME_CLUSTER_70B";

export interface KernelDispatchRequest {
  readonly requestId: string;
  readonly kernelId: string;
  readonly workloadClass: WorkloadClass;
  readonly trustedOrigin: boolean;
  readonly mutatesState: boolean;
  readonly requiresExactFp64: boolean;
  readonly requiresFixedFunctionGraphics?: boolean;
  readonly payloadBytes: number;
  readonly arithmeticIntensity: number;
  readonly precision: PrecisionDialect;
  readonly lease: CacheColorLease;
  readonly deadlineUs: number;
  readonly concurrentTenants?: number;
  readonly chipletNumaEnabled?: boolean;
}

export type GovernorReasonCode =
  | "FAST_LANE_CACHE_PINNED"
  | "OFFLOAD_ABOVE_BOUNDARY_CROSSOVER"
  | "THERMAL_HEADROOM_IDLING"
  | "ATTESTED_UNTRUSTED_OR_MUTATION"
  | "CHIPLET_NUMA_CPU_FALLBACK"
  | "FIXED_FUNCTION_GRAPHICS_OFFLOAD"
  | "EXACT_FP64_CMOS_FLOOR"
  | "CLUSTER_PRP_RING_ROUTED";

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
  emptyFlag: 0 | 1;
  fullFlag: 0 | 1;
  iterationParity: 0 | 1;
  laneCode: 0 | 1;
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
  ringDepthD: number;
  tileSizeKB: number;
  fmaPolyOrder: 2 | 3 | 4;
  conditionalSoftmaxRescale: boolean;
  ue5m3RefreshIntervalD: number;
  crossoverFlopRatio: number;
  speculationThermalFloorPct: number;
  weaveCommSmCap: number;
  simdVectorWidthBits: 256 | 512;
  linearizedLut1D: boolean;
}

export interface TelemetrySample {
  readonly timestamp: number;
  readonly requestId: string;
  readonly workloadClass: WorkloadClass;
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
  readonly id: number;
  readonly side: "west-cpu" | "east-gpu";
  readonly label: string;
  readonly active: boolean;
  readonly health: "NOMINAL" | "WARM" | "DEGRADED" | "ISOLATED";
  readonly utilizationPct: number;
  readonly tempC: number;
  readonly cacheColorId: number;
  readonly catWayMaskHex: string;
  readonly sriovVf?: string;
}

export interface ControlRegisters {
  readonly CR0: "0x01" | "0x02" | "0x03";
  readonly CR0Label: string;
  readonly CR1: "0xF001" | "0xF0B2";
  readonly CR1Label: string;
  readonly CR2: string;
  readonly CR3: string;
  readonly CR4: number;
  readonly lamportRoot: string;
  readonly wireDeltaBytes: number;
  readonly equivalentJsonBytes: number;
  readonly compressionRatio: number;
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
  cpuAllocationPct: number;
  thermalHeadroomPct: number;
  chipletNumaPenalty: boolean;
  estopEngaged: boolean;
  estopReason: string | null;
  predicates: ActionLockPredicates;
  registers: ControlRegisters;
  rails: Record<BusRailId, BusRailState>;
  tiles: SiliconTileState[];
}

export const MULTI_WORKLOAD_BENCHMARKS = [
  {
    workload: "Network Packet + AES-GCM",
    payloadLabel: "32 KB · 8 tenants",
    payloadBytes: 32 * 1024,
    discreteGpuUs: 1200.3,
    v3MonolithicUs: 11.8,
    v3ChipletNumaUs: 11.8,
    routingDecision: "CPU (virtualdb + AVX-512)",
  },
  {
    workload: "Real-Time DSP / SDR",
    payloadLabel: "64 KB · 4 tenants",
    payloadBytes: 64 * 1024,
    discreteGpuUs: 1200.6,
    v3MonolithicUs: 12.5,
    v3ChipletNumaUs: 12.5,
    routingDecision: "CPU (RTF 0.89 vs 1.15 GPU)",
  },
  {
    workload: "VirtualDB SQL Overlay",
    payloadLabel: "256 KB · 8 tenants",
    payloadBytes: 256 * 1024,
    discreteGpuUs: 1202.6,
    v3MonolithicUs: 16.7,
    v3ChipletNumaUs: 16.7,
    routingDecision: "CPU (virtualdb L3 CAT)",
  },
  {
    workload: "Ray Tracing / Volume",
    payloadLabel: "2 MB · 4 tenants",
    payloadBytes: 2 * 1024 * 1024,
    discreteGpuUs: 1224.8,
    v3MonolithicUs: 102.6,
    v3ChipletNumaUs: 102.6,
    routingDecision: "CPU (ISPC SPMD-on-SIMD)",
  },
  {
    workload: "Financial / Sci Monte Carlo",
    payloadLabel: "8 MB · 8 tenants",
    payloadBytes: 8 * 1024 * 1024,
    discreteGpuUs: 1459.3,
    v3MonolithicUs: 944.2,
    v3ChipletNumaUs: 944.2,
    routingDecision: "CPU (beats 1,200 µs PCIe tax)",
  },
  {
    workload: "3D Rasterization Fixed-Func",
    payloadLabel: "16 MB · 4 tenants",
    payloadBytes: 16 * 1024 * 1024,
    discreteGpuUs: 1264.8,
    v3MonolithicUs: 1266.3,
    v3ChipletNumaUs: 1328.1,
    routingDecision: "HW Offload (Monolithic) / CPU Fallback (Chiplet)",
  },
] as const;
