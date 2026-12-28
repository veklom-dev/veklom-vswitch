import React, { useState, useEffect, useCallback } from "react";
import {
  Network,
  GitBranch,
  Layers,
  Shield,
  Terminal,
  Activity,
  Radio,
  Server,
  Cpu,
  Menu,
  X,
} from "lucide-react";
import type {
  AgentDefinition,
  SEKEDOutput,
  ArbiterOSVerdict,
  MemoryCycle,
  DecisionFrame,
  SAIQDoctrine,
  UACPEvent,
  PolicySandbox,
  PilotInjectionResult,
  SysconEntry,
  MCPStatusResponse,
  QuantumTelemetry,
} from "./types";
import { buildWebSocketUrl } from "./utils/ws";
import { SwarmMapPanel } from "./components/SwarmMapPanel";
import { RunSpinePanel } from "./components/RunSpinePanel";
import { RunsLedgerPanel } from "./components/RunsLedgerPanel";
import { CouncilMatrixPanel } from "./components/CouncilMatrixPanel";
import { OperatorTerminalPanel, type StreamedJobRecord } from "./components/OperatorTerminalPanel";
import { TelemetryClimatePanel } from "./components/TelemetryClimatePanel";
import { VeklomHostPanel } from "./components/VeklomHostPanel";
import { VChipSiliconPanel } from "./components/VChipSiliconPanel";
import { VSwitchFactoryPanel } from "./components/VSwitchFactoryPanel";

type ViewId =
  | "factory"
  | "swarm"
  | "spine"
  | "ledger"
  | "council"
  | "terminal"
  | "vchip"
  | "telemetry"
  | "host";

const NAV_ITEMS: {
  id: ViewId;
  label: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "factory", label: "VSwitch Factory", sub: "Live Proof & Cartridges", icon: Radio },
  { id: "swarm", label: "Swarm Map", sub: "30-Unit NOC Topology", icon: Network },
  { id: "spine", label: "Run Spine", sub: "Frames & PGL Genome", icon: GitBranch },
  { id: "ledger", label: "Runs Ledger", sub: "30 Agents & 24h Memory", icon: Layers },
  { id: "council", label: "Council Matrix", sub: "ConGov · ArbiterOS · SAIQ", icon: Shield },
  { id: "terminal", label: "Operator Terminal", sub: "CLI · Jobs · MCP Tools", icon: Terminal },
  { id: "vchip", label: "V-Chip & Silicon", sub: "vGPU · AREF Ring · GPC", icon: Cpu },
  { id: "telemetry", label: "Telemetry & Climate", sub: "Zeno SSE · CO2 & Scaling", icon: Activity },
  { id: "host", label: "Veklom Host & Mesh", sub: "9 Services · Disk Proofs", icon: Server },
];

export default function App() {
  const [view, setView] = useState<ViewId>("factory");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [agents, setAgents] = useState<AgentDefinition[]>([]);
  const [frames, setFrames] = useState<DecisionFrame[]>([]);
  const [memoryCycles, setMemoryCycles] = useState<MemoryCycle[]>([]);
  const [sysconEntries, setSysconEntries] = useState<SysconEntry[]>([]);
  const [sekedResult, setSekedResult] = useState<SEKEDOutput | null>(null);
  const [arbiterVerdict, setArbiterVerdict] = useState<ArbiterOSVerdict | null>(null);
  const [saiqDecision, setSaiqDecision] = useState<SAIQDoctrine | null>(null);
  const [jobs, setJobs] = useState<StreamedJobRecord[]>([]);
  const [mcpStatus, setMcpStatus] = useState<MCPStatusResponse | null>(null);
  const [telemetry, setTelemetry] = useState<QuantumTelemetry | null>(null);
  const [totalExecuted, setTotalExecuted] = useState(0);
  const [uptimeSeconds, setUptimeSeconds] = useState(0);
  const [utcClock, setUtcClock] = useState(() => new Date().toISOString().slice(11, 19));

  // Live UTC Clock + local uptime ticker
  useEffect(() => {
    const id = setInterval(() => {
      setUtcClock(new Date().toISOString().slice(11, 19));
      setUptimeSeconds((u) => u + 1);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Initial state hydration
  useEffect(() => {
    Promise.all([
      fetch("/api/agents").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/frames").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/memory/status").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/syscon").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/jobs").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/telemetry").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([ag, fr, mem, sys, jb, tel]) => {
        if (ag?.agents) setAgents(ag.agents);
        if (fr?.frames) setFrames(fr.frames);
        if (mem?.cycles) setMemoryCycles(mem.cycles);
        if (sys?.entries) setSysconEntries(sys.entries);
        if (typeof sys?.totalExecuted === "number") setTotalExecuted(sys.totalExecuted);
        if (typeof sys?.uptimeSeconds === "number") setUptimeSeconds(sys.uptimeSeconds);
        if (jb?.jobs) setJobs(jb.jobs);
        if (tel) setTelemetry(tel);
      })
      .catch(() => {});
  }, []);

  // Poll live MCP status every 5 seconds
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/mcp/status");
        if (res.ok && active) {
          setMcpStatus(await res.json());
        }
      } catch {
        // ignore transient errors
      }
    };
    poll();
    const id = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  // Live WebSocket with automatic exponential backoff reconnect
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(buildWebSocketUrl(window.location));
      } catch {
        return;
      }

      ws.onopen = () => {
        attempt = 0;
      };

      ws.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data) as UACPEvent;
          if (event.type === "agent_update") {
            const updated = event.payload as AgentDefinition;
            setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          } else if (event.type === "frame_sealed") {
            const frame = event.payload as DecisionFrame;
            setFrames((prev) =>
              prev.some((f) => f.frameId === frame.frameId) ? prev : [frame, ...prev].slice(0, 50)
            );
            setTotalExecuted((n) => n + 1);
          } else if (event.type === "memory_cycle") {
            const cycle = event.payload as MemoryCycle;
            setMemoryCycles((prev) => [cycle, ...prev].slice(0, 30));
          } else if (event.type === "seked_directive") {
            setSekedResult(event.payload as SEKEDOutput);
          } else if (event.type === "arbiter_verdict") {
            setArbiterVerdict(event.payload as ArbiterOSVerdict);
          } else if (event.type === "saiq_routing") {
            setSaiqDecision(event.payload as SAIQDoctrine);
          } else if (event.type === "syscon_log") {
            const entry = event.payload as SysconEntry;
            setSysconEntries((prev) =>
              prev.some((x) => x.id === entry.id) ? prev : [entry, ...prev].slice(0, 100)
            );
          } else if (event.type === "job_update") {
            const updatedJob = event.payload as StreamedJobRecord;
            setJobs((prev) => {
              const exists = prev.some((j) => j.id === updatedJob.id);
              if (exists) return prev.map((j) => (j.id === updatedJob.id ? updatedJob : j));
              return [updatedJob, ...prev].slice(0, 25);
            });
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        attempt++;
        const delay = Math.min(10000, 1000 * Math.pow(1.6, attempt));
        reconnectTimer = window.setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  // API Handlers
  const handleActivateAgent = useCallback(async (id: number) => {
    const res = await fetch(`/api/agents/${id}/activate`, { method: "POST" });
    if (res.ok) {
      const updated = (await res.json()) as AgentDefinition;
      setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setTotalExecuted((n) => n + 1);
    }
  }, []);

  const handleCycleAgent = useCallback(async (id: number) => {
    const res = await fetch(`/api/memory/cycle/${id}`, { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      if (data.agent) {
        setAgents((prev) => prev.map((a) => (a.id === data.agent.id ? data.agent : a)));
      }
      if (Array.isArray(data.activeCycles)) {
        setMemoryCycles(data.activeCycles);
      }
      setTotalExecuted((n) => n + 1);
    }
  }, []);

  const handleSetAgentStatus = useCallback(
    async (id: number, status: AgentDefinition["status"]) => {
      const res = await fetch(`/api/agents/${id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const updated = (await res.json()) as AgentDefinition;
        setAgents((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      }
    },
    []
  );

  const handlePilotInject = useCallback(
    async (
      intent: string,
      policySandbox: PolicySandbox,
      agentId?: number
    ): Promise<PilotInjectionResult | null> => {
      const res = await fetch("/api/pilot/inject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent, policySandbox, agentId }),
      });
      if (!res.ok) return null;
      const result = (await res.json()) as PilotInjectionResult;
      setSekedResult(result.sekedOutput);
      setArbiterVerdict(result.verdict);
      setSaiqDecision(result.saiqDecision);
      if (result.frame) {
        const f = result.frame;
        setFrames((prev) =>
          prev.some((x) => x.frameId === f.frameId) ? prev : [f, ...prev].slice(0, 50)
        );
      }
      setTotalExecuted((n) => n + 1);
      return result;
    },
    []
  );

  const handleRunMcpProbe = useCallback(async (targetId: string): Promise<string | null> => {
    const res = await fetch("/api/mcp/call", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "verify_remote_state",
        arguments: { target_id: targetId, zeno_cycles: 512 },
      }),
    });
    if (!res.ok) return "MCP server unavailable.";
    const data = await res.json();
    const content = data?.result?.content?.[0]?.text;
    return typeof content === "string" ? content : JSON.stringify(data.result);
  }, []);

  const handleRunDiagnostics = useCallback(async () => {
    const res = await fetch("/api/system/stress-test", { method: "POST" });
    if (!res.ok) return null;
    return await res.json();
  }, []);

  const handleVerifyFrame = useCallback(async (frame: DecisionFrame): Promise<boolean> => {
    const res = await fetch("/api/frames/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(frame),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data.valid);
  }, []);

  const handleCompileSeked = useCallback(async (sigma: number, ci: number, si: number) => {
    const res = await fetch("/api/seked/compile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sigma, ci, si }),
    });
    if (!res.ok) return null;
    const out = (await res.json()) as SEKEDOutput;
    setSekedResult(out);
    return out;
  }, []);

  const handleSealFrame = useCallback(
    async (agentId: number, prompt: string, seked: SEKEDOutput, action: string) => {
      const res = await fetch("/api/frames/seal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentId,
          prompt,
          contextWindow: "uacp_v5_council",
          sekedScores: seked,
          action,
        }),
      });
      if (res.ok) {
        const frame = (await res.json()) as DecisionFrame;
        setFrames((prev) =>
          prev.some((x) => x.frameId === frame.frameId) ? prev : [frame, ...prev].slice(0, 50)
        );
      }
    },
    []
  );

  const handleValidateArbiter = useCallback(
    async (
      op: string,
      args: Record<string, unknown>,
      constraints: string[],
      taintSources: string[]
    ) => {
      const res = await fetch("/api/arbiteros/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bindings: [{ op, args, constraints, taintSources }],
          contextHash: `council-${Date.now().toString(36)}`,
        }),
      });
      if (!res.ok) return null;
      const verdict = (await res.json()) as ArbiterOSVerdict;
      setArbiterVerdict(verdict);
      return verdict;
    },
    []
  );

  const handleRouteSaiq = useCallback(
    async (payload: {
      carbonEstimate: number;
      waterEstimate: number;
      latencyMs: number;
      costUsd: number;
      policyViolated: boolean;
    }) => {
      const res = await fetch("/api/saiq/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      const decision = (await res.json()) as SAIQDoctrine;
      setSaiqDecision(decision);
      return decision;
    },
    []
  );

  const handleStartStreamJob = useCallback(async (goal: string) => {
    const res = await fetch("/api/jobs/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ goal }),
    });
    if (res.ok) {
      const job = (await res.json()) as StreamedJobRecord;
      setJobs((prev) =>
        prev.some((j) => j.id === job.id) ? prev : [job, ...prev].slice(0, 25)
      );
    }
  }, []);

  const mcpConnected = Boolean(mcpStatus?.local_mcp?.connected);
  const mcpReconnecting = Boolean(mcpStatus?.local_mcp?.reconnecting);
  const activeAgentsCount = agents.filter((a) => a.status === "active").length;
  const blockedAgentsCount = agents.filter((a) => a.status === "blocked").length;

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between">
      <div className="space-y-5">
        {/* Brand Header */}
        <div className="flex items-center gap-2.5 px-3 pt-4">
          <div className="w-8 h-8 rounded bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center shrink-0">
            <Radio className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-xs font-mono font-bold tracking-wider text-slate-100">
              UACP <span className="text-cyan-400">V5.0</span>
            </div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
              CONTROL PLANE NOC
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav aria-label="System Operations" className="px-2 space-y-1">
          <div className="px-2 pb-1 text-[10px] font-mono uppercase tracking-widest text-slate-500">
            SYSTEM OPERATIONS
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-md flex items-center gap-3 transition-colors border ${
                  active
                    ? "bg-cyan-500/10 border-cyan-500/40 text-slate-100"
                    : "border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-cyan-400" : "text-slate-500"}`} />
                <div className="min-w-0">
                  <div className="text-xs font-semibold leading-tight truncate">{item.label}</div>
                  <div className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                    {item.sub}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Swarm Topology Radar Card */}
        <div className="mx-3 bg-[#06080b] border border-white/10 rounded-md p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-400">
            <Radio className="w-3 h-3" />
            <span>SWARM TOPOLOGY RADAR</span>
          </div>
          <div className="space-y-1 text-[10px] font-mono">
            <div className="flex justify-between gap-2 whitespace-nowrap">
              <span className="text-slate-500">Connected Units:</span>
              <span className="text-slate-200 tabular-nums">{agents.length} Nodes</span>
            </div>
            <div className="flex justify-between gap-2 whitespace-nowrap">
              <span className="text-slate-500">Rendering Grid:</span>
              <span className="text-slate-200">Concentric Orbit</span>
            </div>
            <div className="flex justify-between gap-2 whitespace-nowrap">
              <span className="text-slate-500">Governance:</span>
              <span className="text-emerald-400">ArbiterOS v5.0</span>
            </div>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/10 text-[10px] font-mono text-slate-400 tabular-nums">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" /> {activeAgentsCount}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />{" "}
              {Math.max(0, agents.length - activeAgentsCount - blockedAgentsCount)}
            </span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" /> {blockedAgentsCount}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Live MCP-IO Status Summary */}
      <div className="p-3 border-t border-white/10 text-[11px] font-mono space-y-1.5 bg-[#080c11]">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">MCP-IO STATUS:</span>
          <span className={mcpConnected ? "text-emerald-400 font-semibold" : "text-amber-400 font-semibold"}>
            {mcpConnected ? "NORMAL" : mcpReconnecting ? "RECONNECTING" : "OFFLINE"}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">MCP TOOLS:</span>
          <span className="text-cyan-400 tabular-nums">
            {mcpStatus?.local_mcp?.toolCount ?? 0} Registered
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">SEALED FRAMES:</span>
          <span className="text-slate-200 tabular-nums">{frames.length}</span>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--color-uacp-bg)] text-[var(--color-uacp-text)]">
      {/* Top Status Bar (matches UACP v5 screenshot) */}
      <header className="h-12 shrink-0 bg-[#080b10] border-b border-white/10 px-3 sm:px-4 flex items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((o) => !o)}
            className="lg:hidden p-1.5 rounded border border-white/10 text-slate-300 hover:bg-white/5"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400 shadow-[0_0_8px_rgba(6,182,212,0.8)]" />
            <span className="text-xs sm:text-sm font-mono font-bold tracking-widest text-slate-100 whitespace-nowrap">
              UACP V5 CONTROL PLANE
            </span>
          </div>

          <div className="hidden xl:flex items-center gap-4 text-[11px] font-mono text-slate-400 border-l border-white/10 pl-4">
            <span>NODE_ID: US-EAST-B82</span>
            <span>OS_HEALTH: <strong className="text-emerald-400">100%</strong></span>
            <span
              data-testid="mcp-status-badge"
              className={`px-2 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${
                mcpConnected
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : mcpReconnecting
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                  : "bg-red-500/15 border-red-500/40 text-red-300"
              }`}
            >
              {mcpConnected ? "MCP LIVE" : mcpReconnecting ? "MCP RECONNECTING" : "MCP OFFLINE"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <div className="hidden md:flex items-center gap-2.5">
            <div className="text-right leading-tight">
              <div className="text-[9px] font-mono text-slate-500 uppercase">ARBITEROS STATUS</div>
              <div className="text-[10px] font-mono font-semibold text-emerald-400">
                ENFORCING / MODE_01
              </div>
            </div>
            <div className="w-16 h-1.5 bg-white/10 rounded overflow-hidden">
              <div className="h-full w-4/5 bg-emerald-400" />
            </div>
          </div>

          <span className="text-xs font-mono text-slate-300 tabular-nums whitespace-nowrap">
            {utcClock} UTC
          </span>
        </div>
      </header>

      {/* Main Layout: Left Sidebar (Desktop) + Content Viewport */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-[252px] shrink-0 bg-[#0b0f14] border-r border-white/10 overflow-y-auto custom-scrollbar">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 top-12 z-40 flex">
            <div className="w-[260px] max-w-[82vw] bg-[#0b0f14] border-r border-white/15 h-full overflow-y-auto shadow-2xl">
              {sidebarContent}
            </div>
            <button
              type="button"
              aria-label="Close navigation drawer"
              onClick={() => setMobileMenuOpen(false)}
              className="flex-1 bg-black/60 backdrop-blur-[1px]"
            />
          </div>
        )}

        {/* Active View Main Canvas */}
        <main className="flex-1 min-w-0 p-3 sm:p-4 lg:p-5 overflow-y-auto custom-scrollbar">
          {view === "swarm" && (
            <SwarmMapPanel
              agents={agents}
              sysconEntries={sysconEntries}
              telemetry={telemetry}
              totalExecuted={totalExecuted}
              uptimeSeconds={uptimeSeconds}
              mcpConnected={mcpConnected}
              onActivateAgent={handleActivateAgent}
              onCycleAgent={handleCycleAgent}
              onSetAgentStatus={handleSetAgentStatus}
              onPilotInject={handlePilotInject}
              onRunMcpProbe={handleRunMcpProbe}
              onRunDiagnostics={handleRunDiagnostics}
            />
          )}

          {view === "factory" && <VSwitchFactoryPanel frames={frames} />}

          {view === "spine" && (
            <RunSpinePanel frames={frames} onVerifyFrame={handleVerifyFrame} />
          )}

          {view === "ledger" && (
            <RunsLedgerPanel
              agents={agents}
              memoryCycles={memoryCycles}
              onActivateAgent={handleActivateAgent}
              onCycleAgent={handleCycleAgent}
              onSetAgentStatus={handleSetAgentStatus}
            />
          )}

          {view === "council" && (
            <CouncilMatrixPanel
              sekedResult={sekedResult}
              arbiterVerdict={arbiterVerdict}
              saiqDecision={saiqDecision}
              onCompileSeked={handleCompileSeked}
              onSealFrame={handleSealFrame}
              onValidateArbiter={handleValidateArbiter}
              onRouteSaiq={handleRouteSaiq}
            />
          )}

          {view === "terminal" && (
            <OperatorTerminalPanel
              mcpConnected={mcpConnected}
              jobs={jobs}
              onStartStreamJob={handleStartStreamJob}
            />
          )}

          {view === "vchip" && <VChipSiliconPanel />}

          {view === "telemetry" && <TelemetryClimatePanel />}

          {view === "host" && <VeklomHostPanel />}
        </main>
      </div>

      {/* Bottom Security & Bus Telemetry Strip (matches Veklom-RealTerminal screenshot) */}
      <footer className="h-7 shrink-0 bg-[#05070a] border-t border-white/10 px-3 sm:px-4 flex items-center justify-between text-[10px] font-mono text-slate-500">
        <div className="flex items-center gap-4 truncate">
          <span>ENCRYPT: TLS_1.3_CHACHA20_POLY1305</span>
          <span className="hidden sm:inline">SESSION: B82-ALPHA-77</span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="text-emerald-400">• UACP_CORE_UP</span>
          <span className={mcpConnected ? "text-cyan-400" : "text-amber-400"}>
            • {mcpConnected ? "MCP_BUS_CONNECTED" : "MCP_BUS_RECONNECTING"}
          </span>
        </div>
      </footer>
    </div>
  );
}
