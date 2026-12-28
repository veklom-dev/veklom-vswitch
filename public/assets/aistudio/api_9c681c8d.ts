/**
 * Typed client API wrapper for VGPU Fabric OS.
 * Holds Bearer auth tokens strictly in JS memory (never localStorage or sessionStorage).
 */

import type {
  AuditLogRecord,
  BusLifecycleState,
  BusRailId,
  FalsificationReport,
  RsiTuningProposal,
  SiliconCompilerParams,
  SwitchboardPreset,
  SwitchboardState,
  TelemetrySample,
} from '../engine/contracts';
import type { CrossoverCurvePoint, WeaveSmAllocation } from '../engine/governor';
import type { SollyaEvalResult, TwillScheduleMetrics, Ue5m3ScaleResult } from '../engine/siliconEngine';
import type { TensorShardRecord, WalFrame } from '../engine/virtualDb';

export interface AuthSessionClient {
  userId: number;
  email: string;
  displayName: string;
  role: 'Admin' | 'Operator' | 'Auditor';
  jti: string;
  exp: number;
}

export interface FabricStateResponse {
  switchboard: SwitchboardState & { wireDeltaHex: string };
  compilerParams: SiliconCompilerParams;
  twillMetrics: TwillScheduleMetrics;
  falsification: FalsificationReport;
  weaveSample: WeaveSmAllocation;
  sollyaProbe: SollyaEvalResult;
  ue5m3Probe: Ue5m3ScaleResult;
  arefRing: {
    backingMode?: 'SharedArrayBuffer+Atomics';
    slotBytes?: number;
    depthD: number;
    occupancy: number;
    parity: 0 | 1;
    generation?: number;
    totalPuts: number;
    totalConsumed: number;
    lastSlotHex?: string;
    slots: Array<{
      slotIndex: number;
      emptyFlag: 0 | 1;
      fullFlag: 0 | 1;
      iterationParity: 0 | 1;
      laneCode: 0 | 1;
      byteLength: number;
    }>;
  };
  governorSummary: {
    totalDispatches: number;
    sloAttainmentPct: number;
    avgLatencyUs: number;
    p95LatencyUs: number;
    avgTflops: number;
    avgSfuStallPct: number;
    cpuSharePct: number;
    gpuOffloadSharePct: number;
  };
  telemetryWindow: TelemetrySample[];
  crossoverCurve: CrossoverCurvePoint[];
  benchmarks: {
    multiWorkload: Array<{
      workload: string;
      payloadLabel: string;
      payloadBytes: number;
      discreteGpuUs: number;
      v1OriginalUs: number;
      v2HybridUs: number;
      v3MonolithicUs: number;
      v3ChipletNumaUs: number;
      routingDecision: string;
      group: string;
    }>;
    unifiedV3V4: Array<{
      workload: string;
      v3Baseline: number;
      prevUnifiedSpeedup: number;
      ultimateUnifiedSpeedup: number;
      fullV4Speedup: number;
      prevEnergyPct: number;
      ultimateEnergyPct: number;
      fullV4EnergyPct: number;
      driver: string;
    }>;
    tdpWarpScaling: Array<{
      warps: number;
      v1: number;
      v2: number;
      v3: number;
      sloDiscrete: number;
      sloV1: number;
      sloV2: number;
      sloV3: number;
    }>;
  };
  virtualDb: {
    currentEpoch: number;
    availableEpochs: number[];
    leases: Array<{
      leaseId: string;
      tenantId: string;
      cacheColorId: number;
      catWayMask: number;
      hugePageArenaId: number;
      basePhysOffset: number;
      maxBytes: number;
      sriovVfIndex?: number;
      active: boolean;
    }>;
    shards: TensorShardRecord[];
    wal: WalFrame[];
  };
  rsi: {
    config: {
      enabled: boolean;
      sloTargetPct: number;
      sfuStallThresholdPct: number;
      thermalFloorTriggerPct: number;
      minSamplesForAutoTune: number;
    };
    proposals: RsiTuningProposal[];
    historyCount: number;
  };
  auditChain: {
    valid: boolean;
    checkedRecords: number;
    latestLamportHash: string;
    brokenAtId: number | null;
    sqliteIntegrity: string;
  };
  auth: {
    claimRequired: boolean;
    session: AuthSessionClient | null;
  };
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers ?? {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export function fetchFabricState(token?: string | null): Promise<FabricStateResponse> {
  return apiRequest<FabricStateResponse>('/api/fabric/state', { method: 'GET' }, token);
}

export function applySwitchboardPreset(preset: SwitchboardPreset, token?: string | null) {
  return apiRequest('/api/switchboard/preset', { method: 'POST', body: JSON.stringify({ preset }) }, token);
}

export function updateCpuAllocation(cpuAllocationPct: number, token?: string | null) {
  return apiRequest('/api/switchboard/allocation', { method: 'POST', body: JSON.stringify({ cpuAllocationPct }) }, token);
}

export function updateEnvironment(thermalHeadroomPct: number, chipletNumaPenalty: boolean, token?: string | null) {
  return apiRequest(
    '/api/switchboard/environment',
    { method: 'POST', body: JSON.stringify({ thermalHeadroomPct, chipletNumaPenalty }) },
    token
  );
}

export function updateActionPredicates(predicates: Record<string, boolean>, token?: string | null) {
  return apiRequest('/api/switchboard/predicates', { method: 'POST', body: JSON.stringify(predicates) }, token);
}

export function engageHardwareEstop(reason: string, token?: string | null) {
  return apiRequest('/api/switchboard/estop/engage', { method: 'POST', body: JSON.stringify({ reason }) }, token);
}

export function clearHardwareEstop(confirmResourceId: string, justification: string, token?: string | null) {
  return apiRequest(
    '/api/switchboard/estop/clear',
    { method: 'POST', body: JSON.stringify({ confirmResourceId, justification }) },
    token
  );
}

export function transitionBusRail(
  payload: {
    railId: BusRailId;
    action?: 'recover';
    lifecycle?: BusLifecycleState;
    faultMessage?: string;
    suggestedFixPillar?: string;
  },
  token?: string | null
) {
  return apiRequest('/api/switchboard/rail', { method: 'POST', body: JSON.stringify(payload) }, token);
}

export function fetchAuditLogs(token?: string | null) {
  return apiRequest<{
    logs: AuditLogRecord[];
    verification: {
      valid: boolean;
      checkedRecords: number;
      latestLamportHash: string;
      brokenAtId: number | null;
      sqliteIntegrity: string;
    };
  }>('/api/audit/logs?limit=100', { method: 'GET' }, token);
}
