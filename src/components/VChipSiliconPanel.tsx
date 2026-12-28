import React, { useEffect, useState, useCallback } from "react";
import {
  Cpu,
  ShieldAlert,
  ShieldCheck,
  Zap,
  Database,
  RotateCcw,
  FileCheck2,
  Play,
  Code2,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type {
  BusRailId,
  FalsificationReport,
  GovernorDecision,
  SwitchboardPreset,
  SwitchboardState,
  WorkloadClass,
} from "../core/vchip/contracts";
import type { CrossoverCurvePoint, WeaveSmAllocation } from "../core/vchip/governor";
import type { SollyaEvalResult, TwillScheduleMetrics, Ue5m3ScaleResult } from "../core/vchip/siliconEngine";
import type { TensorShardRecord, WalFrame } from "../core/vchip/virtualDb";
import type { GpcCompilationResult, GpcPipelineGraph } from "../core/gpc-compiler";

interface RingSnapshot {
  backingMode: string;
  slotBytes: number;
  depthD: number;
  occupancy: number;
  parity: 0 | 1;
  generation: number;
  totalPuts: number;
  totalConsumed: number;
  lastSlotHex: string;
  slots: Array<{
    slotIndex: number;
    emptyFlag: 0 | 1;
    fullFlag: 0 | 1;
    iterationParity: 0 | 1;
    laneCode: 0 | 1;
    byteLength: number;
  }>;
}

interface VChipStatePayload {
  switchboard: SwitchboardState;
  wireDeltaHex: string;
  wireDeltaBytes: number;
  governor: {
    summary: {
      totalDispatches: number;
      sloAttainmentPct: number;
      avgLatencyUs: number;
      p95LatencyUs: number;
      avgTflops: number;
      avgSfuStallPct: number;
      cpuSharePct: number;
      gpuOffloadSharePct: number;
    };
    thermalHeadroomPct: number;
    chipletNumaMode: boolean;
    crossoverCurve: CrossoverCurvePoint[];
    twill: TwillScheduleMetrics;
    weave: WeaveSmAllocation;
    sollyaProbe: SollyaEvalResult;
    ue5m3Probe: Ue5m3ScaleResult;
  };
  ring: RingSnapshot;
  virtualDb: {
    currentEpoch: number;
    availableEpochs: number[];
    leases: Array<{
      leaseId: string;
      tenantId: string;
      cacheColorId: number;
      catWayMask: number;
      active: boolean;
    }>;
    shards: TensorShardRecord[];
    wal: WalFrame[];
  };
  falsification: FalsificationReport;
}

interface ProofArtifact {
  id: string;
  filename: string;
  category: string;
  sizeBytes: number;
  sha256: string;
  status: "VERIFIED_PASS" | "RECORDED" | "FAIL";
  summary: string;
  highlights: Record<string, string | number | boolean>;
}

interface ProofVaultPayload {
  vaultDir: string;
  totalArtifacts: number;
  verifiedPassCount: number;
  merkleChainHash: string;
  artifacts: ProofArtifact[];
}

const DISPATCH_PRESETS: Array<{
  label: string;
  workloadClass: WorkloadClass;
  payloadBytes: number;
  arithmeticIntensity: number;
  mutatesState: boolean;
  trustedOrigin: boolean;
  precision: string;
}> = [
  {
    label: "32 KB AES-GCM (Fast Lane)",
    workloadClass: "NETWORK_PACKET_AES",
    payloadBytes: 32 * 1024,
    arithmeticIntensity: 16,
    mutatesState: false,
    trustedOrigin: true,
    precision: "FP32",
  },
  {
    label: "256 KB VirtualDB Overlay (Attested)",
    workloadClass: "VIRTUALDB_SQL_OVERLAY",
    payloadBytes: 256 * 1024,
    arithmeticIntensity: 32,
    mutatesState: true,
    trustedOrigin: true,
    precision: "FP64",
  },
  {
    label: "16 MB Rasterization (Boundary)",
    workloadClass: "RASTER_3D_FIXED_FUNC",
    payloadBytes: 16 * 1024 * 1024,
    arithmeticIntensity: 64,
    mutatesState: false,
    trustedOrigin: true,
    precision: "FP32",
  },
  {
    label: "32 MB FA4 Prefill UE5M3 (Offload)",
    workloadClass: "ATTENTION_PREFILL_FA4",
    payloadBytes: 32 * 1024 * 1024,
    arithmeticIntensity: 128,
    mutatesState: true,
    trustedOrigin: false,
    precision: "FP4_UE5M3",
  },
];

export function VChipSiliconPanel() {
  const [state, setState] = useState<VChipStatePayload | null>(null);
  const [proofs, setProofs] = useState<ProofVaultPayload | null>(null);
  const [proofFilter, setProofFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lastDecision, setLastDecision] = useState<{
    decision: GovernorDecision;
    pqcAlgorithm?: string;
    pqcSha?: string;
  } | null>(null);

  // VirtualDB SQL state
  const [sqlQuery, setSqlQuery] = useState("SELECT * FROM shards ORDER BY payload_bytes DESC");
  const [sqlRows, setSqlRows] = useState<TensorShardRecord[] | null>(null);
  const [sqlMeta, setSqlMeta] = useState<string | null>(null);
  const [sqlError, setSqlError] = useState<string | null>(null);

  // GPC DAG Compiler state
  const [gpcJson, setGpcJson] = useState("");
  const [gpcResult, setGpcResult] = useState<(GpcCompilationResult & { codeSha256?: string }) | null>(null);
  const [gpcError, setGpcError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [stRes, pfRes, gpcRes] = await Promise.all([
        fetch("/api/vchip/state"),
        fetch("/api/vchip/proofs"),
        fetch("/api/gpc/demo"),
      ]);
      if (stRes.ok) setState(await stRes.json());
      if (pfRes.ok) setProofs(await pfRes.json());
      if (gpcRes.ok) {
        const d = (await gpcRes.json()) as {
          graph: GpcPipelineGraph;
          compiled: GpcCompilationResult;
          codeSha256: string;
        };
        setGpcJson((prev) => prev || JSON.stringify(d.graph, null, 2));
        setGpcResult((prev) => prev || { ...d.compiled, codeSha256: d.codeSha256 });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handlePreset = async (preset: SwitchboardPreset) => {
    setBusyAction(`preset-${preset}`);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/vchip/preset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error || "Preset update blocked");
      } else {
        setStatusMsg(`Switchboard -> ${preset} (CR0=${data.switchboard.registers.CR0}, EP-${data.switchboard.registers.CR4})`);
        await loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleEstopToggle = async () => {
    if (!state) return;
    const action = state.switchboard.estopEngaged ? "clear" : "engage";
    setBusyAction("estop");
    setStatusMsg(null);
    try {
      const res = await fetch("/api/vchip/estop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reason: action === "engage" ? "Operator NOC Action Lock E-Stop" : undefined,
        }),
      });
      if (res.ok) {
        setStatusMsg(
          action === "engage"
            ? "Hardware Action Lock E-Stop ENGAGED — 0 bytes mutated."
            : "E-Stop CLEARED — all 5 hardware predicates verified."
        );
        await loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRailAction = async (railId: BusRailId, action: "fault" | "recover") => {
    setBusyAction(`rail-${railId}`);
    try {
      const res = await fetch(`/api/vchip/rail/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ railId }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleDispatch = async (preset: (typeof DISPATCH_PRESETS)[number]) => {
    setBusyAction(`dispatch-${preset.workloadClass}`);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/vchip/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workloadClass: preset.workloadClass,
          payloadBytes: preset.payloadBytes,
          arithmeticIntensity: preset.arithmeticIntensity,
          mutatesState: preset.mutatesState,
          trustedOrigin: preset.trustedOrigin,
          precision: preset.precision,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error || "Dispatch rejected");
      } else {
        setLastDecision({
          decision: data.decision,
          pqcAlgorithm: data.pqcAttestation?.algorithm,
          pqcSha: data.pqcAttestation?.payloadSha256,
        });
        setStatusMsg(
          `Dispatched ${preset.workloadClass} -> ${data.decision.target} [${data.decision.lane}] in ${data.decision.estimatedLatencyUs} µs`
        );
        await loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleThermalToggle = async (nextChiplet: boolean, nextThermal: number) => {
    setBusyAction("thermal");
    try {
      await fetch("/api/vchip/thermal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ thermalHeadroomPct: nextThermal, chipletNumaMode: nextChiplet }),
      });
      await loadAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunSql = async (e: React.FormEvent) => {
    e.preventDefault();
    setSqlError(null);
    try {
      const res = await fetch("/api/vchip/vdb/sql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: sqlQuery }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSqlError(data.error || "Query rejected");
      } else {
        setSqlRows(data.rows);
        setSqlMeta(`${data.rows.length} rows · ${data.elapsedUs} µs · filter=${data.parsedFilter}`);
      }
    } catch (err: unknown) {
      setSqlError(err instanceof Error ? err.message : "SQL error");
    }
  };

  const handleRollback = async (epoch: number) => {
    setBusyAction(`rb-${epoch}`);
    try {
      const res = await fetch("/api/vchip/vdb/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetEpoch: epoch }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatusMsg(`Zero-copy rollback to EP-${data.rolledBackTo} -> new EP-${data.newEpoch} (${data.restoredShards} shards).`);
        setSqlRows(null);
        await loadAll();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleCompileGpc = async (overrideGraph?: GpcPipelineGraph) => {
    setGpcError(null);
    setBusyAction("gpc");
    try {
      const payload = overrideGraph ?? JSON.parse(gpcJson);
      const res = await fetch("/api/gpc/compile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      setGpcResult(data);
      if (!data.ok) {
        setGpcError(data.errors?.join(" | ") || "Compilation failed");
      }
    } catch (err: unknown) {
      setGpcError(err instanceof Error ? err.message : "Invalid DAG JSON");
    } finally {
      setBusyAction(null);
    }
  };

  if (loading || !state) {
    return (
      <div className="noc-surface rounded-md p-6 text-xs font-mono text-slate-400 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
        Hydrating V-Chip Silicon Switchboard, SharedArrayBuffer AREF Ring & Proof Vault...
      </div>
    );
  }

  const { switchboard, governor, ring, virtualDb, falsification } = state;
  const displayedShards = sqlRows ?? virtualDb.shards;
  const filteredProofs =
    proofs?.artifacts.filter((a) => proofFilter === "ALL" || a.category === proofFilter) ?? [];

  return (
    <div className="space-y-5">
      {/* Top 4-KPI Executive Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="noc-surface rounded-md p-3.5 space-y-1">
          <div className="text-[10px] font-mono uppercase text-slate-500">SWITCHBOARD CR0 / CR1</div>
          <div className="flex items-baseline justify-between">
            <span className="text-base font-mono font-bold text-cyan-300">
              {switchboard.registers.CR0} · EP-{switchboard.registers.CR4}
            </span>
            <span className="text-[10px] font-mono text-emerald-400">
              {state.wireDeltaBytes}B ({switchboard.registers.compressionRatio}x)
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            {switchboard.registers.CR0Label}
          </div>
        </div>

        <div className="noc-surface rounded-md p-3.5 space-y-1">
          <div className="text-[10px] font-mono uppercase text-slate-500">LOCK-FREE AREF RING (SAB)</div>
          <div className="flex items-baseline justify-between">
            <span data-testid="aref-ring-puts" className="text-base font-mono font-bold text-emerald-300 tabular-nums">
              {ring.occupancy}/{ring.depthD} slots · {ring.totalPuts} puts
            </span>
            <span className="text-[10px] font-mono text-slate-400">{ring.slotBytes}B/slot</span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            {ring.backingMode} · parity={ring.parity}
          </div>
        </div>

        <div className="noc-surface rounded-md p-3.5 space-y-1">
          <div className="text-[10px] font-mono uppercase text-slate-500">FALSIFICATION & SILICON</div>
          <div className="flex items-baseline justify-between">
            <span
              data-testid="falsification-badge"
              className={`text-base font-mono font-bold ${falsification.passed ? "text-emerald-400" : "text-red-400"}`}
            >
              {falsification.passed ? "6/6 INVARIANTS PASS" : "VIOLATION DETECTED"}
            </span>
            <span className="text-[10px] font-mono text-cyan-300">
              UE5M3 {governor.ue5m3Probe.headroomVsE4m3}x
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            Sollya 2^x err={governor.sollyaProbe.relativeError.toExponential(1)} · Weave {governor.weave.activeSmUtilizationPct}% SM
          </div>
        </div>

        <div className="noc-surface rounded-md p-3.5 space-y-1">
          <div className="text-[10px] font-mono uppercase text-slate-500">DISK-HASHED PROOF VAULT</div>
          <div className="flex items-baseline justify-between">
            <span className="text-base font-mono font-bold text-amber-300 tabular-nums">
              {proofs?.totalArtifacts ?? 0} Reports
            </span>
            <span className="text-[10px] font-mono text-emerald-400">
              {proofs?.verifiedPassCount ?? 0} VERIFIED_PASS
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-400 truncate">
            Chain SHA-256: {proofs?.merkleChainHash.slice(0, 18)}…
          </div>
        </div>
      </div>

      {statusMsg && (
        <div
          data-testid="vchip-status-banner"
          className="px-3.5 py-2 rounded border border-cyan-500/35 bg-cyan-500/10 text-xs font-mono text-cyan-200 flex items-center justify-between gap-2"
        >
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-[10px] text-slate-400 hover:text-slate-100"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Section 1: 16-Tile Switchboard + 23B CR Wire Delta + 5-Predicate E-Stop */}
      <section className="noc-surface rounded-md p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-cyan-400" />
            <div>
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                RaftSlab 16-Tile Silicon Switchboard & 23-Byte CR0–CR4 Wire Delta
              </h2>
              <p className="text-[11px] font-mono text-slate-500">
                8 West CPU (AVX-512 + Intel CAT) · 8 East GPU (SR-IOV VF) · 5-Predicate Hardware Action Lock
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["all-private", "hybrid-smart", "cloud-surge"] as SwitchboardPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                disabled={busyAction !== null || switchboard.estopEngaged}
                onClick={() => handlePreset(p)}
                className={`px-2.5 py-1 rounded text-[11px] font-mono border uppercase transition-colors disabled:opacity-40 ${
                  switchboard.preset === p
                    ? "bg-cyan-500/15 border-cyan-500/50 text-cyan-200"
                    : "bg-[#06080b] border-white/10 text-slate-400 hover:border-white/25"
                }`}
              >
                {p}
              </button>
            ))}

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleEstopToggle}
              className={`px-3 py-1 rounded text-[11px] font-mono font-semibold border uppercase flex items-center gap-1.5 ${
                switchboard.estopEngaged
                  ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/30"
                  : "bg-red-500/15 border-red-500/45 text-red-300 hover:bg-red-500/25"
              }`}
            >
              {switchboard.estopEngaged ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" /> Clear E-Stop
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5" /> Engage E-Stop
                </>
              )}
            </button>
          </div>
        </div>

        {/* 16-Tile Grid (8 West CPU / 8 East GPU) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-8 space-y-3">
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {switchboard.tiles.map((tile) => {
                const isCpu = tile.side === "west-cpu";
                const borderColor =
                  tile.health === "ISOLATED"
                    ? "border-red-500/45 bg-red-950/20"
                    : tile.health === "DEGRADED"
                      ? "border-amber-500/50 bg-amber-950/20"
                      : tile.active
                        ? isCpu
                          ? "border-emerald-500/40 bg-emerald-500/10"
                          : "border-cyan-500/40 bg-cyan-500/10"
                        : "border-white/10 bg-[#06080b] opacity-55";
                return (
                  <div key={tile.id} className={`rounded border p-2 font-mono ${borderColor}`}>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={isCpu ? "text-emerald-300 font-semibold" : "text-cyan-300 font-semibold"}>
                        {tile.label}
                      </span>
                      <span className="text-[9px] text-slate-400">{tile.tempC}°C</span>
                    </div>
                    <div className="mt-1 text-[11px] font-bold text-slate-100 tabular-nums">
                      {tile.active ? `${tile.utilizationPct}%` : "IDLE"}
                    </div>
                    <div className="text-[9px] text-slate-500 truncate mt-0.5">
                      {tile.sriovVf ? `${tile.sriovVf} · ` : ""}
                      {tile.catWayMaskHex}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 4 Inlaid Bus Rails */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(Object.values(switchboard.rails)).map((rail) => (
                <div
                  key={rail.id}
                  className="bg-[#06080b] border border-white/10 rounded p-2.5 font-mono space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-slate-200 uppercase">{rail.id}</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded border ${
                        rail.lifecycle === "FAULT"
                          ? "border-red-500/40 bg-red-500/15 text-red-300"
                          : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      }`}
                    >
                      {rail.lifecycle}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{rail.label}</div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>{rail.latencyUs} µs</span>
                    <span>{rail.throughputGbps} GB/s</span>
                  </div>
                  <div className="pt-1 flex justify-end">
                    {rail.lifecycle === "FAULT" ? (
                      <button
                        type="button"
                        onClick={() => handleRailAction(rail.id, "recover")}
                        className="text-[10px] text-emerald-300 hover:underline"
                      >
                        1-Click Recover →
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRailAction(rail.id, "fault")}
                        className="text-[10px] text-slate-500 hover:text-amber-300"
                      >
                        Inject Fault
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: 23-Byte Wire Delta + 5-Predicate Action Lock */}
          <div className="xl:col-span-4 bg-[#06080b] border border-white/10 rounded p-3 space-y-3 font-mono text-[11px]">
            <div>
              <div className="text-[10px] uppercase text-cyan-400 mb-1">
                23-BYTE BINARY WIRE DELTA (CR0–CR4)
              </div>
              <div className="p-2 rounded bg-[#0a0f16] border border-cyan-500/25 text-cyan-200 break-all text-[10px]">
                0x{state.wireDeltaHex}
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-400">
                <span>CR0: {switchboard.registers.CR0}</span>
                <span>CR1: {switchboard.registers.CR1}</span>
                <span>CR4: EP-{switchboard.registers.CR4}</span>
                <span>vs JSON: {switchboard.registers.equivalentJsonBytes}B</span>
              </div>
            </div>

            <div className="border-t border-white/10 pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase">
                <span className="text-slate-400">5-PREDICATE ACTION LOCK</span>
                <span className={switchboard.estopEngaged ? "text-red-400 font-bold" : "text-emerald-400 font-bold"}>
                  {switchboard.estopEngaged ? "FENCED-ESTOP" : "PERMITTED"}
                </span>
              </div>
              {Object.entries(switchboard.predicates).map(([key, ok]) => (
                <div key={key} className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-400">{key}</span>
                  <span className={ok ? "text-emerald-400" : "text-red-400"}>{ok ? "TRUE" : "FALSE"}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Two-Lane Governor, SharedArrayBuffer AREF Ring & Crossover Curve */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                Two-Lane Governor & SharedArrayBuffer AREF Ring
              </h2>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => handleThermalToggle(!governor.chipletNumaMode, governor.thermalHeadroomPct)}
                className={`px-2 py-0.5 rounded border ${
                  governor.chipletNumaMode
                    ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                    : "bg-[#06080b] border-white/15 text-slate-400"
                }`}
              >
                Chiplet NUMA: {governor.chipletNumaMode ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleThermalToggle(governor.chipletNumaMode, governor.thermalHeadroomPct < 20 ? 68 : 14)
                }
                className={`px-2 py-0.5 rounded border ${
                  governor.thermalHeadroomPct < 20
                    ? "bg-red-500/15 border-red-500/40 text-red-300"
                    : "bg-[#06080b] border-white/15 text-slate-400"
                }`}
              >
                Thermal: {governor.thermalHeadroomPct}%
              </button>
            </div>
          </div>

          {/* Workload Dispatch Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {DISPATCH_PRESETS.map((preset) => (
              <button
                key={preset.workloadClass}
                type="button"
                disabled={busyAction !== null || switchboard.estopEngaged}
                onClick={() => handleDispatch(preset)}
                className="text-left px-3 py-2 rounded bg-[#06080b] border border-white/10 hover:border-cyan-500/50 transition-colors disabled:opacity-40"
              >
                <div className="flex items-center justify-between text-[11px] font-mono font-semibold text-slate-100">
                  <span>{preset.label}</span>
                  <Play className="w-3 h-3 text-cyan-400 shrink-0" />
                </div>
                <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                  AI={preset.arithmeticIntensity} FLOP/B · {preset.precision} ·{" "}
                  {preset.mutatesState ? "Mutates Overlay" : "Read-Only"}
                </div>
              </button>
            ))}
          </div>

          {lastDecision && (
            <div
              data-testid="governor-last-decision"
              className="p-2.5 rounded bg-[#070b11] border border-emerald-500/30 font-mono text-[11px] space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-emerald-300 font-semibold">
                  {lastDecision.decision.target} [{lastDecision.decision.lane}]
                </span>
                <span className="text-cyan-300">{lastDecision.decision.estimatedLatencyUs} µs</span>
              </div>
              <div className="text-[10px] text-slate-400">
                Reason: {lastDecision.decision.reasonCode} · TFLOPS: {lastDecision.decision.effectiveTflops} ·
                SFU Stall: {lastDecision.decision.sfuStallPct}%
              </div>
              {lastDecision.pqcAlgorithm && (
                <div className="text-[10px] text-slate-500 truncate">
                  PQC Signed: {lastDecision.pqcAlgorithm} · {lastDecision.pqcSha?.slice(0, 20)}…
                </div>
              )}
            </div>
          )}

          {/* 8-Slot SharedArrayBuffer AREF Ring Visualizer */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
              <span>SHAREDARRAYBUFFER 64B RING SLOTS (E / F / PARITY)</span>
              <span>HEX: 0x{ring.lastSlotHex.slice(0, 16)}…</span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {ring.slots.map((s) => (
                <div
                  key={s.slotIndex}
                  className={`p-1.5 rounded border font-mono text-center ${
                    s.fullFlag === 1
                      ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                      : "border-white/10 bg-[#06080b] text-slate-500"
                  }`}
                >
                  <div className="text-[10px] font-bold">S{s.slotIndex}</div>
                  <div className="text-[9px]">
                    E{s.emptyFlag} F{s.fullFlag} P{s.iterationParity}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Abstraction-Boundary Crossover Curve Chart */}
        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                Abstraction-Boundary Crossover (CPU SIMD vs 1,200 µs PCIe Tax)
              </h2>
              <p className="text-[11px] font-mono text-slate-500">
                6.6 MB Dense (128 FLOP/B) / 26.6 MB Balanced (32 FLOP/B) · Weave SM={governor.weave.optimalCommSms}/{governor.weave.totalSms}
              </p>
            </div>
            <span className="text-[10px] font-mono text-cyan-300">
              {governor.twill.memoryBandwidthGBs} GB/s L3 CAT
            </span>
          </div>

          <div className="h-[225px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={governor.crossoverCurve} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="payloadLabel" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} unit="µs" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#06080b",
                    border: "1px solid rgba(255,255,255,0.12)",
                    fontSize: "11px",
                    fontFamily: "monospace",
                  }}
                />
                <Line type="monotone" dataKey="cpuBalancedUs" name="CPU Balanced (32 F/B)" stroke="#10b981" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="cpuDenseUs" name="CPU Dense (128 F/B)" stroke="#06b6d4" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="gpuOffloadUs" name="GPU SR-IOV (PCIe)" stroke="#f59e0b" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="gpuChipletNumaUs" name="GPU Chiplet NUMA" stroke="#ef4444" strokeWidth={1.5} strokeDasharray="4 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Section 3: VirtualDB L3 CAT Overlays, Safe SQL & Zero-Copy Rollback + 6-Invariant Falsification */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 noc-surface rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                VirtualDB L3 CAT Overlays, Safe SQL & Zero-Copy Rollback
              </h2>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-mono">
              <span className="text-slate-400">ACTIVE: EP-{virtualDb.currentEpoch}</span>
              {virtualDb.availableEpochs.slice(1, 4).map((ep) => (
                <button
                  key={ep}
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleRollback(ep)}
                  className="px-2 py-0.5 rounded bg-[#06080b] border border-amber-500/35 text-amber-300 hover:bg-amber-500/15 flex items-center gap-1"
                >
                  <RotateCcw className="w-2.5 h-2.5" /> EP-{ep}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleRunSql} className="flex gap-2">
            <input
              type="text"
              aria-label="VirtualDB SQL query"
              value={sqlQuery}
              onChange={(e) => setSqlQuery(e.target.value)}
              className="flex-1 bg-[#06080b] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-xs uppercase"
            >
              Run SQL
            </button>
          </form>

          {sqlError && <div className="text-[11px] font-mono text-red-400">{sqlError}</div>}
          {sqlMeta && <div className="text-[10px] font-mono text-emerald-400">{sqlMeta}</div>}

          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="text-[10px] text-slate-500 border-b border-white/10">
                <tr>
                  <th className="py-1.5 pr-2">COLOR</th>
                  <th className="py-1.5 pr-2">SHARD KEY</th>
                  <th className="py-1.5 pr-2">PRECISION</th>
                  <th className="py-1.5 pr-2">BYTES</th>
                  <th className="py-1.5 pr-2">A_PHYS</th>
                  <th className="py-1.5">STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-slate-300">
                {displayedShards.map((shard) => (
                  <tr key={shard.shardKey}>
                    <td className="py-1.5 pr-2 text-cyan-300">C{shard.cacheColorId}</td>
                    <td className="py-1.5 pr-2 text-slate-100">{shard.shardKey}</td>
                    <td className="py-1.5 pr-2">{shard.precision}</td>
                    <td className="py-1.5 pr-2 tabular-nums">{shard.payloadBytes.toLocaleString()}</td>
                    <td className="py-1.5 pr-2 text-slate-400">{shard.physAddressHex}</td>
                    <td className="py-1.5">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded ${
                          shard.status === "OVERLAY_COMMITTED"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : shard.status === "ROLLED_BACK"
                              ? "bg-amber-500/15 text-amber-300"
                              : "bg-white/5 text-slate-400"
                        }`}
                      >
                        {shard.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 6-Invariant Falsification Suite */}
        <section className="xl:col-span-5 noc-surface rounded-md p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                6-Invariant Falsification Gate
              </h2>
            </div>
            <span className="text-[10px] font-mono text-emerald-400">GATE BEFORE COMMIT</span>
          </div>

          <div className="space-y-2">
            {falsification.checks.map((c) => (
              <div
                key={c.id}
                className="p-2.5 rounded bg-[#06080b] border border-white/10 font-mono text-[11px] flex items-start gap-2"
              >
                {c.passed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-slate-200 font-semibold">{c.name}</div>
                  <div className="text-[10px] text-slate-400 leading-snug mt-0.5">{c.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Section 4: GPC DAG Pipeline Compiler & Verified Disk Proof Vault */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                GPC DAG Pipeline Compiler (Kahn Sort → Safe Python)
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleCompileGpc()}
                className="px-2.5 py-1 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-[11px] uppercase"
              >
                Compile DAG
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  handleCompileGpc({
                    name: "cycle_probe",
                    nodes: [
                      { id: "n1", type: "CsvFileInput", config: { path: "in.csv" } },
                      { id: "n2", type: "FilterRows", config: { column: "x", operator: ">", value: 1 } },
                    ],
                    edges: [
                      { source: "n1", target: "n2" },
                      { source: "n2", target: "n1" },
                    ],
                  })
                }
                className="px-2.5 py-1 rounded bg-[#06080b] border border-amber-500/40 text-amber-300 font-mono text-[11px]"
              >
                Test Cycle Gate
              </button>
            </div>
          </div>

          <textarea
            rows={7}
            aria-label="GPC pipeline graph JSON"
            value={gpcJson}
            onChange={(e) => setGpcJson(e.target.value)}
            className="w-full bg-[#06080b] border border-white/15 rounded p-2.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500 custom-scrollbar"
          />

          {gpcError && (
            <div
              data-testid="gpc-error-box"
              className="p-2.5 rounded bg-red-950/25 border border-red-500/40 text-[11px] font-mono text-red-300 flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{gpcError}</span>
            </div>
          )}

          {gpcResult && gpcResult.ok && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-emerald-300">
                <span>Order: {gpcResult.executionOrder.join(" → ")}</span>
                <span>SHA-256: {gpcResult.codeSha256?.slice(0, 14)}…</span>
              </div>
              <pre
                data-testid="gpc-python-output"
                className="p-3 rounded bg-[#06080b] border border-cyan-500/25 text-[11px] font-mono text-cyan-200 overflow-x-auto max-h-56 custom-scrollbar"
              >
                {gpcResult.pythonCode}
              </pre>
            </div>
          )}
        </section>

        {/* Verified Disk-Hashed Proof Vault */}
        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                SHA-256 Verified V-Chip & Falsification Proof Vault
              </h2>
            </div>
            <div className="flex items-center gap-1">
              {["ALL", "V-Chip Silicon", "Falsification", "VLink / Consensus", "Benchmark"].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setProofFilter(cat)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                    proofFilter === cat
                      ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-200"
                      : "bg-[#06080b] border-white/10 text-slate-400"
                  }`}
                >
                  {cat === "V-Chip Silicon" ? "V-Chip" : cat === "VLink / Consensus" ? "VLink" : cat}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 max-h-[385px] overflow-y-auto custom-scrollbar pr-1">
            {filteredProofs.map((proof) => (
              <div
                key={proof.filename}
                className="p-2.5 rounded bg-[#06080b] border border-white/10 font-mono text-[11px] space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-100 font-semibold truncate">{proof.id}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] shrink-0 ${
                      proof.status === "VERIFIED_PASS"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : proof.status === "FAIL"
                          ? "bg-red-500/15 text-red-300"
                          : "bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {proof.status}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">{proof.summary}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>{proof.category} · {(proof.sizeBytes / 1024).toFixed(1)} KB</span>
                  <span className="text-cyan-400/80">sha256:{proof.sha256.slice(0, 16)}…</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
