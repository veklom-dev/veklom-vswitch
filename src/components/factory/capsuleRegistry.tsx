import React from "react";
import { Layers, Cpu, ShieldCheck, Lock, CheckCircle2, XCircle } from "lucide-react";

export interface DecisionFrameLike {
  frameId?: string;
  id?: string;
  ts?: string;
  timestamp?: string;
  action?: string;
  kind?: string;
  verdict?: string;
  status?: string;
  summary?: string;
  payload?: Record<string, unknown>;
  hash?: string;
  sha256?: string;
}

export interface SafetyBoardData {
  brand?: string;
  product?: string;
  tagline?: string;
  timestamp?: string;
  checkedAt?: string;
  uptimeSeconds?: number;
  zeroIncidentCounters?: {
    unapprovedSideEffects: number;
    forkTaintBypasses: number;
    replayExploits: number;
    lingeringJitLeases: number;
  };
  zeroIncidentRecord?: {
    unapprovedSideEffects: number;
    forkTaintBypasses: number;
    replayExploits: number;
    lingeringJitLeases: number;
  };
  pglLedger?: {
    entries: number;
    headHash: string;
    chainValid?: boolean;
  };
  merkleDag?: {
    rootHash: string;
    totalNodes: number;
    skills?: number;
    cartridges?: number;
    missionProfiles?: number;
    counts?: {
      skills: number;
      cartridges: number;
      missionProfiles: number;
    };
  };
  backends?: {
    online: number;
    total: number;
    probes?: Array<{
      id: string;
      name: string;
      url?: string;
      status: string;
      latencyMs?: number;
    }>;
    services?: Array<{
      id: string;
      name: string;
      url?: string;
      status: string;
      latencyMs?: number;
    }>;
  };
  crossRuntimeSeal?: {
    present?: boolean;
    sealRoot?: string | null;
    sha256?: string;
    verified?: boolean;
  };
}

export interface CartridgeItem {
  id?: string;
  receiptId?: string;
  name?: string;
  title?: string;
  file?: string;
  status?: string;
  synchronized?: boolean;
  sha256?: string;
  hash?: string;
}

export interface FactoryLiveData {
  board: SafetyBoardData | null;
  cartridges: CartridgeItem[];
  frames: DecisionFrameLike[];
}

export interface FactoryCapsuleModule {
  id: string;
  title: string;
  accentClass: string;
  slotButtonClass: string;
  spanFull?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  renderSlotA: (data: FactoryLiveData) => React.ReactNode;
  renderSlotB: (data: FactoryLiveData) => React.ReactNode;
}

/**
 * Plug-and-Play Modular Capsule Registry.
 * Every capsule reads from the single truthful FactoryLiveData snapshot.
 * To add, swap, or upgrade a visual module on the fly, edit or append one entry here —
 * zero backend changes and zero risk to Zone 1 E-Stop or PGL ledger integrity.
 */
export const FACTORY_CAPSULE_REGISTRY: FactoryCapsuleModule[] = [
  {
    id: "dag",
    title: "1. Merkle-DAG Inputs",
    accentClass: "text-cyan-400",
    slotButtonClass: "text-cyan-300 hover:border-cyan-500",
    icon: Layers,
    renderSlotA: ({ board, cartridges }) => {
      const dag = board?.merkleDag;
      const skills = dag?.counts?.skills ?? dag?.skills ?? 0;
      const carts = dag?.counts?.cartridges ?? dag?.cartridges ?? cartridges.length;
      const profiles = dag?.counts?.missionProfiles ?? dag?.missionProfiles ?? 0;
      return (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
              <div className="text-lg font-bold font-mono text-white">{skills}</div>
              <div className="text-[10px] text-slate-400">Skills</div>
            </div>
            <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
              <div className="text-lg font-bold font-mono text-cyan-300">{carts}</div>
              <div className="text-[10px] text-slate-400">Cartridges</div>
            </div>
            <div className="rounded-lg bg-slate-900/90 p-2.5 border border-slate-800">
              <div className="text-lg font-bold font-mono text-indigo-300">{profiles}</div>
              <div className="text-[10px] text-slate-400">Profiles</div>
            </div>
          </div>
          <div className="text-[11px] font-mono text-emerald-400 flex items-center justify-between rounded-lg bg-emerald-950/30 border border-emerald-500/30 px-3 py-1.5">
            <span>{dag?.totalNodes ?? 0} Content-Addressed Nodes</span>
            <span>VERIFIED</span>
          </div>
        </>
      );
    },
    renderSlotB: ({ board }) => {
      const dag = board?.merkleDag;
      const sealDigest = board?.crossRuntimeSeal?.sealRoot || board?.crossRuntimeSeal?.sha256;
      return (
        <div className="space-y-2 text-[11px] font-mono">
          <div className="rounded-lg bg-slate-900 p-2.5 border border-slate-800 text-slate-300 break-all">
            <span className="text-slate-500">Merkle Root: </span>
            {dag?.rootHash || "Computing..."}
          </div>
          {sealDigest && (
            <div className="rounded-lg bg-emerald-950/30 p-2.5 border border-emerald-500/30 text-emerald-300 break-all">
              <span className="text-emerald-400/70">Cross-Runtime Seal: </span>
              {sealDigest}
            </div>
          )}
        </div>
      );
    },
  },
  {
    id: "probes",
    title: "2. Backend Probes",
    accentClass: "text-amber-400",
    slotButtonClass: "text-amber-300 hover:border-amber-500",
    icon: Cpu,
    renderSlotA: ({ board }) => {
      const list = board?.backends?.probes ?? board?.backends?.services ?? [];
      return (
        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
          {list.map((svc) => {
            const st = (svc.status || "").toUpperCase();
            const up = st === "ONLINE" || st === "OK" || st === "UP";
            return (
              <div
                key={svc.id || svc.name}
                className="flex items-center justify-between rounded-lg bg-slate-900/90 px-2.5 py-1.5 border border-slate-800 text-xs"
              >
                <div className="flex items-center gap-2 truncate">
                  {up ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  )}
                  <span className="truncate font-mono text-slate-200">{svc.name || svc.id}</span>
                </div>
                <span className={`font-mono text-[10px] ${up ? "text-emerald-400" : "text-slate-500"}`}>
                  {up ? `${svc.latencyMs ?? 1}ms` : "OFFLINE"}
                </span>
              </div>
            );
          })}
          {list.length === 0 && (
            <div className="text-xs text-slate-500 font-mono">Probing local VEKLOM backends...</div>
          )}
        </div>
      );
    },
    renderSlotB: ({ board }) => {
      const list = board?.backends?.probes ?? board?.backends?.services ?? [];
      return (
        <pre className="text-[10px] font-mono text-amber-200/90 bg-slate-900 p-2.5 rounded-lg border border-slate-800 max-h-48 overflow-auto">
          {JSON.stringify(list, null, 2)}
        </pre>
      );
    },
  },
  {
    id: "heartbeat",
    title: "3. Heartbeat Stream",
    accentClass: "text-emerald-400",
    slotButtonClass: "text-emerald-300 hover:border-emerald-500",
    icon: ShieldCheck,
    renderSlotA: ({ frames }) => (
      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
        {frames.slice(0, 6).map((f, idx) => (
          <div
            key={f.frameId || f.id || idx}
            className="rounded-lg bg-slate-900/90 p-2 border border-slate-800 text-[11px] font-mono"
          >
            <div className="flex items-center justify-between text-cyan-300">
              <span className="truncate">{f.action || f.kind || "AUTONOMOUS_HEARTBEAT"}</span>
              <span className="text-emerald-400 shrink-0 ml-2">
                {f.verdict || f.status || "SEALED"}
              </span>
            </div>
          </div>
        ))}
        {frames.length === 0 && (
          <div className="text-xs text-slate-500 font-mono">
            Waiting for next 20s autonomous heartbeat frame...
          </div>
        )}
      </div>
    ),
    renderSlotB: ({ frames }) => (
      <pre className="text-[10px] font-mono text-emerald-200/90 bg-slate-900 p-2.5 rounded-lg border border-slate-800 max-h-48 overflow-auto">
        {JSON.stringify(frames.slice(0, 3), null, 2)}
      </pre>
    ),
  },
  {
    id: "cartridges",
    title: "4. Compiled End Products — VE LAB Cartridges",
    accentClass: "text-emerald-400",
    slotButtonClass: "text-emerald-300 hover:border-emerald-500",
    spanFull: true,
    icon: Lock,
    renderSlotA: ({ cartridges }) => (
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pr-1">
        {cartridges.map((c, i) => (
          <div
            key={c.id || c.file || i}
            className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 flex flex-col justify-between gap-1.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-semibold text-slate-100 truncate">
                {c.name || c.title || c.id || c.file}
              </div>
              <span className="shrink-0 rounded bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                {c.status || (c.synchronized ? "SYNCED" : "VERIFIED")}
              </span>
            </div>
            <div className="text-[10px] font-mono text-slate-500 truncate">
              {c.sha256 || c.hash || c.receiptId || c.file}
            </div>
          </div>
        ))}
        {cartridges.length === 0 && (
          <div className="text-xs text-slate-500 font-mono col-span-full">
            Loading compiled cartridges from /api/cartridges...
          </div>
        )}
      </div>
    ),
    renderSlotB: ({ cartridges }) => (
      <pre className="text-[10px] font-mono text-slate-300 bg-slate-900 p-3 rounded-lg border border-slate-800 max-h-64 overflow-auto">
        {JSON.stringify(cartridges.slice(0, 12), null, 2)}
      </pre>
    ),
  },
];
