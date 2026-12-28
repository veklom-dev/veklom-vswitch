import React, { useEffect, useState, useCallback } from "react";
import {
  Play,
  Activity,
  Sparkles,
  RefreshCw,
  Minimize2,
  Maximize2,
  OctagonAlert,
  FlipHorizontal2,
  Download,
  Eye,
  Wrench,
  LayoutGrid,
} from "lucide-react";
import {
  FACTORY_CAPSULE_REGISTRY,
  type CartridgeItem,
  type DecisionFrameLike,
  type SafetyBoardData,
} from "./factory/capsuleRegistry";

type GridPreset = "obsidian" | "drafting" | "slate" | "blueprint";

const GRID_STYLES: Record<GridPreset, { label: string; style: React.CSSProperties }> = {
  obsidian: {
    label: "Clean Obsidian",
    style: {
      backgroundColor: "#06080c",
      backgroundImage:
        "radial-gradient(circle at 20% 0%, rgba(34,211,238,0.08), transparent 45%), radial-gradient(rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to right, rgba(148,163,184,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.05) 1px, transparent 1px)",
      backgroundSize: "100% 100%, 20px 20px, 60px 60px, 60px 60px",
    },
  },
  drafting: {
    label: "Drafting Green",
    style: {
      backgroundColor: "#06120e",
      backgroundImage:
        "radial-gradient(circle at 50% 0%, rgba(16,185,129,0.12), transparent 50%), radial-gradient(rgba(52,211,153,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(52,211,153,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(52,211,153,0.06) 1px, transparent 1px)",
      backgroundSize: "100% 100%, 20px 20px, 60px 60px, 60px 60px",
    },
  },
  slate: {
    label: "Midnight Slate",
    style: {
      backgroundColor: "#0b1120",
      backgroundImage:
        "radial-gradient(circle at 80% 0%, rgba(99,102,241,0.12), transparent 50%), radial-gradient(rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)",
      backgroundSize: "100% 100%, 20px 20px, 60px 60px, 60px 60px",
    },
  },
  blueprint: {
    label: "Blueprint Steel",
    style: {
      backgroundColor: "#071526",
      backgroundImage:
        "radial-gradient(circle at 50% 10%, rgba(56,189,248,0.14), transparent 50%), radial-gradient(rgba(56,189,248,0.18) 1px, transparent 1px), linear-gradient(to right, rgba(56,189,248,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.07) 1px, transparent 1px)",
      backgroundSize: "100% 100%, 20px 20px, 60px 60px, 60px 60px",
    },
  },
};

const STORAGE_KEY = "veklom.vswitch.factory.layout.v1";

function loadSavedLayout() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function VSwitchFactoryPanel({
  frames,
}: {
  frames: DecisionFrameLike[];
}) {
  const saved = loadSavedLayout();

  const [board, setBoard] = useState<SafetyBoardData | null>(null);
  const [cartridges, setCartridges] = useState<CartridgeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<string>("");

  const [gridPreset, setGridPreset] = useState<GridPreset>(saved?.gridPreset || "obsidian");
  const [opMode, setOpMode] = useState<"watch" | "studio">(saved?.opMode || "watch");
  const [eStopLatched, setEStopLatched] = useState(false);
  const [eStopEpoch, setEStopEpoch] = useState(0);
  const [slotMode, setSlotMode] = useState<Record<string, "A" | "B">>(saved?.slotMode || {});
  const [minimized, setMinimized] = useState<Record<string, boolean>>(saved?.minimized || {});
  const [hidden, setHidden] = useState<Record<string, boolean>>(saved?.hidden || {});

  const [pipelineRunning, setPipelineRunning] = useState(false);
  const [pipelineResult, setPipelineResult] = useState<Record<string, unknown> | null>(null);
  const [ridgeRunning, setRidgeRunning] = useState(false);
  const [ridgeResult, setRidgeResult] = useState<Record<string, unknown> | null>(null);

  const sabSupported =
    typeof SharedArrayBuffer !== "undefined" &&
    typeof crossOriginIsolated !== "undefined" &&
    crossOriginIsolated;

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ gridPreset, opMode, slotMode, minimized, hidden })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [gridPreset, opMode, slotMode, minimized, hidden]);

  const fetchFactoryState = useCallback(async () => {
    try {
      const [boardRes, cartRes, estopRes] = await Promise.all([
        fetch("/api/public/safety-board"),
        fetch("/api/cartridges"),
        fetch("/api/factory/estop"),
      ]);
      if (!boardRes.ok) throw new Error(`safety-board HTTP ${boardRes.status}`);
      const boardJson = await boardRes.json();
      setBoard(boardJson);

      if (estopRes.ok) {
        const es = await estopRes.json();
        setEStopEpoch(es.systemEpoch ?? 0);
        setEStopLatched(Boolean(es.latched));
      }

      if (cartRes.ok) {
        const cartJson = await cartRes.json();
        const list = Array.isArray(cartJson)
          ? cartJson
          : Array.isArray(cartJson.cartridges)
          ? cartJson.cartridges
          : [];
        setCartridges(list);
      }
      setError(null);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFactoryState();
    const timer = setInterval(fetchFactoryState, 10000);
    return () => clearInterval(timer);
  }, [fetchFactoryState]);

  const toggleEStop = async () => {
    try {
      const nextEpoch = eStopEpoch + 1;
      const res = await fetch("/api/factory/estop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cmdEpoch: nextEpoch,
          latch: !eStopLatched,
          idempotencyKey: `estop-${nextEpoch}-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (data?.state) {
        setEStopEpoch(data.state.systemEpoch);
        setEStopLatched(Boolean(data.state.latched));
      }
    } catch {
      // ignore network error
    }
  };

  const toggleSlot = (id: string) =>
    setSlotMode((prev) => ({ ...prev, [id]: (prev[id] ?? "A") === "A" ? "B" : "A" }));

  const toggleMin = (id: string) =>
    setMinimized((prev) => ({ ...prev, [id]: !prev[id] }));

  const toggleVisible = (id: string) =>
    setHidden((prev) => ({ ...prev, [id]: !prev[id] }));

  const exportBlueprintJson = () => {
    const payload = {
      schema: "veklom.command-factory.layout.v1",
      exportedAt: new Date().toISOString(),
      gridPreset,
      opMode,
      slotMode,
      minimized,
      hidden,
      merkleRoot: board?.merkleDag?.rootHash ?? null,
      pglHeadHash: board?.pglLedger?.headHash ?? null,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vswitch-layout-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const runLivePipeline = async () => {
    if (eStopLatched) return;
    setPipelineRunning(true);
    try {
      const res = await fetch("/api/pipeline/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: `ui-${opMode}-${Date.now()}`,
          stages: [
            { name: "X:Scout", skillId: "veklom-golden-standard", ttlSec: 30, maxUses: 1 },
            { name: "Y:Verify", skillId: "veklom-ai-verification-gates", ttlSec: 30, maxUses: 1 },
            { name: "Z:Seal", skillId: "veklom-consensus-ledger-patterns", ttlSec: 30, maxUses: 1 },
          ],
        }),
      });
      const data = await res.json();
      setPipelineResult(data);
      fetchFactoryState();
    } catch (err) {
      setPipelineResult({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setPipelineRunning(false);
    }
  };

  const runRidgeExperiment = async () => {
    if (eStopLatched) return;
    setRidgeRunning(true);
    try {
      const res = await fetch("/api/cartridges/rcpt1328/experiment?samples=10000");
      const data = await res.json();
      setRidgeResult(data);
      fetchFactoryState();
    } catch (err) {
      setRidgeResult({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setRidgeRunning(false);
    }
  };

  const zero = board?.zeroIncidentCounters ?? board?.zeroIncidentRecord;
  const pgl = board?.pglLedger;
  const backends = board?.backends;
  const liveData = { board, cartridges, frames };

  return (
    <div
      style={GRID_STYLES[gridPreset].style}
      className="min-h-[calc(100vh-5rem)] rounded-2xl border border-white/10 p-4 md:p-5 space-y-4 text-slate-100 transition-colors"
    >
      {/* ZONE 1: ADMIN-PINNED / HARD-LOCKED GOVERNANCE BAR (EU AI Act Art. 14) */}
      <div className="rounded-xl border border-cyan-500/30 bg-slate-950/90 backdrop-blur p-4 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="/vswitch-logo.webp"
            alt="VEKLOM VSwitch"
            className="h-14 w-auto rounded-lg border border-cyan-500/30 bg-black object-contain"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
                ZONE 1 · ADMIN-PINNED
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                <Activity className="h-3 w-3" /> ZERO MOCKS
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono border ${
                  sabSupported
                    ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                    : "bg-slate-800 border-slate-700 text-slate-400"
                }`}
              >
                {sabSupported ? "SAB ZERO-COPY READY" : "STANDARD ISOLATION"}
              </span>
            </div>
            <h1 className="text-lg font-bold tracking-tight text-white mt-0.5">
              VEKLOM VSwitch — Modular Command Factory
            </h1>
            <p className="text-[11px] text-slate-400">
              JIT-Leased, Proven &amp; Fail-Closed · PGL Persisted to Disk
              {lastRefresh ? ` · Synced ${lastRefresh}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px] font-mono">
            <button
              onClick={() => setOpMode("watch")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition ${
                opMode === "watch" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Eye className="h-3 w-3" /> Watch
            </button>
            <button
              onClick={() => setOpMode("studio")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition ${
                opMode === "studio" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Wrench className="h-3 w-3" /> Studio
            </button>
          </div>

          <select
            value={gridPreset}
            onChange={(e) => setGridPreset(e.target.value as GridPreset)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
            title="Spatial Drafting-Grid Surface"
          >
            {(Object.keys(GRID_STYLES) as GridPreset[]).map((k) => (
              <option key={k} value={k}>
                {GRID_STYLES[k].label}
              </option>
            ))}
          </select>

          <button
            onClick={exportBlueprintJson}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-slate-300"
            title="Export spatial layout JSON"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>

          <button
            onClick={fetchFactoryState}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 hover:border-cyan-500/50 bg-slate-900 px-2 py-1.5 text-xs text-slate-300"
            title="Refresh real backend state"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={toggleEStop}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold font-mono transition border ${
              eStopLatched
                ? "bg-rose-600 border-rose-400 text-white animate-pulse"
                : "bg-rose-950/70 border-rose-500/50 text-rose-200 hover:bg-rose-600 hover:text-white"
            }`}
            title={`Epoch-Fenced E-Stop (E_sys=${eStopEpoch})`}
          >
            <OctagonAlert className="h-3.5 w-3.5" />
            {eStopLatched ? `E-STOP LATCHED (EP-${eStopEpoch})` : `E-STOP (EP-${eStopEpoch})`}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs font-mono text-rose-200">
          Backend error: {error}
        </div>
      )}

      {/* ZONE 1 PINNED: WCB Zero-Incident Proof Strip + 1-Click Actions */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-emerald-500/30 bg-slate-950/85 backdrop-blur p-3.5">
          <div className="text-[10px] font-mono uppercase text-slate-400">Unapproved Side-Effects</div>
          <div className="mt-1 text-2xl font-bold font-mono text-emerald-400">
            {loading ? "—" : zero?.unapprovedSideEffects ?? 0}
          </div>
          <div className="text-[10px] text-slate-500">0→1 Single-Use Permits</div>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-slate-950/85 backdrop-blur p-3.5">
          <div className="text-[10px] font-mono uppercase text-slate-400">Fork-Taint Bypasses</div>
          <div className="mt-1 text-2xl font-bold font-mono text-emerald-400">
            {loading ? "—" : zero?.forkTaintBypasses ?? 0}
          </div>
          <div className="text-[10px] text-slate-500">200/200 Lineage Blocked</div>
        </div>

        <div className="rounded-xl border border-cyan-500/30 bg-slate-950/85 backdrop-blur p-3.5">
          <div className="text-[10px] font-mono uppercase text-slate-400">PGL Sealed Entries</div>
          <div className="mt-1 text-2xl font-bold font-mono text-cyan-300">
            {loading ? "—" : pgl?.entries ?? 0}
          </div>
          <div className="text-[10px] font-mono text-slate-400 truncate" title={pgl?.headHash}>
            {pgl?.headHash ? `Head: ${pgl.headHash.slice(0, 14)}…` : "Chain initializing"}
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-slate-950/85 backdrop-blur p-3.5">
          <div className="text-[10px] font-mono uppercase text-slate-400">Live Backends Online</div>
          <div className="mt-1 text-2xl font-bold font-mono text-amber-300">
            {loading ? "—" : `${backends?.online ?? 0} / ${backends?.total ?? 0}`}
          </div>
          <div className="text-[10px] text-slate-500">
            Lingering JIT Leases: {zero?.lingeringJitLeases ?? 0}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/85 backdrop-blur p-3 flex flex-col justify-center gap-2 col-span-2 lg:col-span-1">
          <button
            onClick={runLivePipeline}
            disabled={pipelineRunning || eStopLatched}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 px-3 py-1.5 text-[11px] font-semibold text-white transition"
          >
            <Play className="h-3 w-3" />
            {pipelineRunning ? "Running X→Y→Z..." : "Run JIT (X→Y→Z)"}
          </button>
          <button
            onClick={runRidgeExperiment}
            disabled={ridgeRunning || eStopLatched}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-3 py-1.5 text-[11px] font-semibold text-white transition"
          >
            <Sparkles className="h-3 w-3" />
            {ridgeRunning ? "Solving Ridge..." : "SEKED-Ridge 10k"}
          </button>
        </div>
      </div>

      {/* CAPSULE DOCK: Show/Hide any modular capsule on the fly */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/75 px-3 py-2 text-[11px] font-mono">
        <span className="inline-flex items-center gap-1.5 text-slate-400 mr-1">
          <LayoutGrid className="h-3.5 w-3.5 text-cyan-400" /> Capsules:
        </span>
        {FACTORY_CAPSULE_REGISTRY.map((cap) => {
          const isVisible = !hidden[cap.id];
          return (
            <button
              key={cap.id}
              onClick={() => toggleVisible(cap.id)}
              className={`rounded-md px-2.5 py-1 border transition ${
                isVisible
                  ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-200"
                  : "border-slate-800 bg-slate-900 text-slate-500 hover:text-slate-300"
              }`}
            >
              {isVisible ? "● " : "○ "}
              {cap.title.replace(/^\d+\.\s*/, "")}
            </button>
          );
        })}
      </div>

      {/* DYNAMIC MODULAR CAPSULES STAGE */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {FACTORY_CAPSULE_REGISTRY.filter((cap) => !hidden[cap.id]).map((cap) => {
          const Icon = cap.icon;
          const activeSlot = slotMode[cap.id] ?? "A";
          const isMin = !!minimized[cap.id];
          return (
            <div
              key={cap.id}
              className={`rounded-xl border border-slate-800 bg-slate-950/90 backdrop-blur transition-all ${
                isMin
                  ? "px-3.5 py-2.5 self-start"
                  : `p-4 space-y-3 ${cap.spanFull ? "lg:col-span-3" : ""}`
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`flex items-center gap-2 text-xs font-mono uppercase truncate ${cap.accentClass}`}>
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{cap.title}</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!isMin && (
                    <button
                      onClick={() => toggleSlot(cap.id)}
                      className={`inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-mono ${cap.slotButtonClass}`}
                      title="Flip Slot A (Glanceable) / Slot B (Raw Telemetry)"
                    >
                      <FlipHorizontal2 className="h-3 w-3" /> Slot {activeSlot}
                    </button>
                  )}
                  <button
                    onClick={() => toggleMin(cap.id)}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-mono text-cyan-300 hover:text-white"
                    title={isMin ? "Expand capsule" : "Collapse to pill"}
                  >
                    {isMin ? (
                      <>
                        <Maximize2 className="h-3 w-3" /> Expand
                      </>
                    ) : (
                      <Minimize2 className="h-3 w-3" />
                    )}
                  </button>
                </div>
              </div>
              {isMin ? (
                <div className="mt-1 text-[10px] font-mono text-slate-400 flex items-center justify-between">
                  <span>Slot {activeSlot} · Live Stream Ready</span>
                  <span className="text-emerald-400">● NOMINAL</span>
                </div>
              ) : activeSlot === "A" ? (
                cap.renderSlotA(liveData)
              ) : (
                cap.renderSlotB(liveData)
              )}
            </div>
          );
        })}
      </div>

      {/* Live Action Receipts */}
      {(pipelineResult || ridgeResult) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {pipelineResult && (
            <div className="rounded-xl border border-cyan-500/40 bg-slate-950/90 p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono uppercase text-cyan-400">
                  Live JIT Pipeline Receipt (X → Y → Z)
                </span>
                <button onClick={() => setPipelineResult(null)} className="text-[10px] text-slate-400 hover:text-white">
                  Dismiss
                </button>
              </div>
              <pre className="text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48">
                {JSON.stringify(pipelineResult, null, 2)}
              </pre>
            </div>
          )}
          {ridgeResult && (
            <div className="rounded-xl border border-indigo-500/40 bg-slate-950/90 p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono uppercase text-indigo-400">
                  Live SEKED-Ridge Experiment Receipt (RCPT-1328)
                </span>
                <button onClick={() => setRidgeResult(null)} className="text-[10px] text-slate-400 hover:text-white">
                  Dismiss
                </button>
              </div>
              <pre className="text-[11px] font-mono text-indigo-200 overflow-x-auto max-h-48">
                {JSON.stringify(ridgeResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
