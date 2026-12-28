import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Activity,
  ShieldCheck,
  ShieldAlert,
  Play,
  RefreshCw,
  Ban,
  Cpu,
  Radio,
  Terminal,
  Send,
  X,
} from "lucide-react";
import type {
  AgentDefinition,
  SwarmCluster,
  PolicySandbox,
  PilotInjectionResult,
  SysconEntry,
  QuantumTelemetry,
} from "../types";
import { computeSwarmLayout, filterSwarmAgents, getAgentCluster } from "../core/swarm";

interface SwarmMapPanelProps {
  agents: AgentDefinition[];
  sysconEntries: SysconEntry[];
  telemetry: QuantumTelemetry | null;
  totalExecuted: number;
  uptimeSeconds: number;
  mcpConnected: boolean;
  onActivateAgent: (id: number) => Promise<void>;
  onCycleAgent: (id: number) => Promise<void>;
  onSetAgentStatus: (id: number, status: AgentDefinition["status"]) => Promise<void>;
  onPilotInject: (
    intent: string,
    policySandbox: PolicySandbox,
    agentId?: number
  ) => Promise<PilotInjectionResult | null>;
  onRunMcpProbe: (targetId: string) => Promise<string | null>;
  onRunDiagnostics: () => Promise<{
    predicted_peak_cycles: number;
    stability_index: number;
    active_agents: number;
    sealed_frames: number;
    mcp_connected: boolean;
  } | null>;
}

const CLUSTERS: ("ALL" | SwarmCluster)[] = ["ALL", "ENG", "OPS", "RES", "REV", "GRO"];

const SANDBOX_OPTIONS: { value: PolicySandbox; label: string }[] = [
  { value: "STANDARD-GOVERNANCE", label: "STANDARD-GOVERNANCE (ArbiterOS Enforcing)" },
  { value: "STRICT-TAINT-ZERO-EGRESS", label: "STRICT-TAINT-ZERO-EGRESS (Zero Exfiltration)" },
  { value: "SEC-BUDGET-CAP-MAX", label: "SEC-BUDGET-CAP-MAX (Strict Cost & Water Gate)" },
  { value: "HIGH-RISK-COUNCIL-GATE", label: "HIGH-RISK-COUNCIL-GATE (Dual Consensus)" },
];

function formatUptime(totalSec: number): string {
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toISOString().slice(11, 19);
  } catch {
    return "00:00:00";
  }
}

export function SwarmMapPanel({
  agents,
  sysconEntries,
  telemetry,
  totalExecuted,
  uptimeSeconds,
  mcpConnected,
  onActivateAgent,
  onCycleAgent,
  onSetAgentStatus,
  onPilotInject,
  onRunMcpProbe,
  onRunDiagnostics,
}: SwarmMapPanelProps) {
  const [query, setQuery] = useState("");
  const [cluster, setCluster] = useState<"ALL" | SwarmCluster>("ALL");
  const [stateFilter, setStateFilter] = useState<"ALL" | "active" | "idle" | "blocked">("ALL");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [selectedAgentId, setSelectedAgentId] = useState<number | null>(null);
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [probeLoading, setProbeLoading] = useState(false);

  const [diagnosticsData, setDiagnosticsData] = useState<{
    predicted_peak_cycles: number;
    stability_index: number;
    active_agents: number;
    sealed_frames: number;
    mcp_connected: boolean;
  } | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);

  // Manual Pilot Injection state
  const [intent, setIntent] = useState("");
  const [policySandbox, setPolicySandbox] = useState<PolicySandbox>("STANDARD-GOVERNANCE");
  const [targetAgentId, setTargetAgentId] = useState<string>("");
  const [injecting, setInjecting] = useState(false);
  const [lastInjection, setLastInjection] = useState<PilotInjectionResult | null>(null);
  const [injectError, setInjectError] = useState<string | null>(null);

  const filteredAgents = useMemo(
    () => filterSwarmAgents(agents, { query, cluster, state: stateFilter }),
    [agents, query, cluster, stateFilter]
  );

  const filteredIds = useMemo(() => new Set(filteredAgents.map((a) => a.id)), [filteredAgents]);
  const layout = useMemo(() => computeSwarmLayout(agents), [agents]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? null,
    [agents, selectedAgentId]
  );

  const activeCount = useMemo(() => agents.filter((a) => a.status === "active").length, [agents]);
  const blockedCount = useMemo(() => agents.filter((a) => a.status === "blocked").length, [agents]);
  const nearLimitCount = useMemo(() => agents.filter((a) => a.messageCount >= 16).length, [agents]);

  const handleDiagnosticsToggle = useCallback(async () => {
    if (diagnosticsOpen) {
      setDiagnosticsOpen(false);
      return;
    }
    setDiagnosticsOpen(true);
    const data = await onRunDiagnostics();
    if (data) setDiagnosticsData(data);
  }, [diagnosticsOpen, onRunDiagnostics]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "d" || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      e.preventDefault();
      handleDiagnosticsToggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleDiagnosticsToggle]);

  const handlePilotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = intent.trim();
    if (!trimmed) {
      setInjectError("Enter an execution intent to dispatch through ArbiterOS.");
      return;
    }
    setInjectError(null);
    setInjecting(true);
    try {
      const parsedId = targetAgentId ? Number(targetAgentId) : undefined;
      const result = await onPilotInject(trimmed, policySandbox, parsedId);
      if (result) {
        setLastInjection(result);
        setIntent("");
      } else {
        setInjectError("Dispatch failed — check server status.");
      }
    } finally {
      setInjecting(false);
    }
  };

  const handleProbe = async (agent: AgentDefinition) => {
    setProbeLoading(true);
    setProbeResult(null);
    try {
      const res = await onRunMcpProbe(`agent_${agent.id}_${agent.designation.toLowerCase().replace(/\s+/g, "_")}`);
      setProbeResult(res || "Probe completed.");
    } finally {
      setProbeLoading(false);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest("[data-agent-node='true']")) return;
    setDragging(true);
    setDragOrigin({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging) return;
    setPan({ x: e.clientX - dragOrigin.x, y: e.clientY - dragOrigin.y });
  };

  const handlePointerUp = () => setDragging(false);

  const sourceColor = (src: SysconEntry["source"]) => {
    switch (src) {
      case "ARBITEROS":
        return "text-cyan-400";
      case "SEKED":
        return "text-emerald-400";
      case "MCP-IO":
        return "text-sky-400";
      case "FRAME":
        return "text-amber-400";
      case "SAIQ":
        return "text-teal-300";
      case "PILOT":
        return "text-indigo-300";
      case "MEMORY":
        return "text-purple-300";
      case "COUNCIL":
        return "text-cyan-300";
      default:
        return "text-emerald-300";
    }
  };

  const nodeColor = (status: AgentDefinition["status"]) => {
    if (status === "active") return { stroke: "#06b6d4", fill: "#0e3a4a" };
    if (status === "blocked") return { stroke: "#ef4444", fill: "#451219" };
    if (status === "consolidating") return { stroke: "#f59e0b", fill: "#422b09" };
    return { stroke: "#475569", fill: "#0f151d" };
  };

  return (
    <div className="space-y-4">
      {/* Top Query & Cluster Filter Bar (matches UACP v5 screenshot) */}
      <div className="noc-surface rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Query Swarm Telemetry"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Query Swarm Telemetry..."
              className="w-full bg-[#06080b] border border-white/10 rounded pl-8 pr-3 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 mr-1">
              CLUSTER:
            </span>
            {CLUSTERS.map((c) => {
              const active = cluster === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCluster(c)}
                  className={`px-2 py-1 text-[11px] font-mono rounded whitespace-nowrap transition-colors ${
                    active
                      ? "bg-cyan-500 text-slate-950 font-semibold"
                      : "bg-[#06080b] text-slate-400 border border-white/10 hover:text-slate-200 hover:border-white/20"
                  }`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-500">
            <span>STATE:</span>
            <select
              aria-label="Filter agents by state"
              value={stateFilter}
              onChange={(e) =>
                setStateFilter(e.target.value as "ALL" | "active" | "idle" | "blocked")
              }
              className="bg-[#06080b] border border-white/10 rounded px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500/70"
            >
              <option value="ALL">ALL STATES</option>
              <option value="active">ACTIVE</option>
              <option value="idle">IDLE</option>
              <option value="blocked">BLOCKED</option>
            </select>
          </label>

          <div className="flex items-center border border-white/10 rounded bg-[#06080b] overflow-hidden">
            <button
              type="button"
              aria-label="Zoom in topology"
              onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/5"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom out topology"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/5 border-x border-white/10"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset topology zoom"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1.5 text-slate-400 hover:text-slate-100 hover:bg-white/5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleDiagnosticsToggle}
            className={`px-2.5 py-1.5 rounded text-[11px] font-mono uppercase tracking-wider border whitespace-nowrap flex items-center gap-1.5 transition-colors ${
              diagnosticsOpen
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                : "bg-[#06080b] border-white/10 text-slate-300 hover:border-cyan-500/50"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            [D] Diagnostics
          </button>
        </div>
      </div>

      {/* Optional [D] Live JSON Diagnostics Drawer (XSS-safe React rendering) */}
      {diagnosticsOpen && (
        <div
          data-testid="swarm-diagnostics-drawer"
          className="noc-surface rounded-md px-4 py-3 space-y-2.5 border-emerald-500/25 bg-emerald-950/10"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-300">
              <ShieldCheck className="w-4 h-4" />
              <span>SWARM DIAGNOSTICS DRAWER [D]</span>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-[11px] font-mono text-slate-300 tabular-nums">
              <span>
                PEAK CYCLES:{" "}
                <strong className="text-cyan-300">
                  {diagnosticsData?.predicted_peak_cycles ?? 2500}
                </strong>
              </span>
              <span>
                STABILITY INDEX:{" "}
                <strong className="text-emerald-400">
                  {((diagnosticsData?.stability_index ?? 0.94) * 100).toFixed(1)}%
                </strong>
              </span>
              <span>
                MATCHED UNITS:{" "}
                <strong className="text-slate-100">
                  {filteredAgents.length}/{agents.length}
                </strong>
              </span>
              <span>
                MCP ADAPTER:{" "}
                <strong className={mcpConnected ? "text-emerald-400" : "text-amber-400"}>
                  {mcpConnected ? "CONNECTED" : "DEGRADED"}
                </strong>
              </span>
            </div>
          </div>
          <pre className="bg-[#06080b] border border-white/10 rounded p-2.5 text-[11px] font-mono text-cyan-200 overflow-x-auto max-h-40 custom-scrollbar">
            {JSON.stringify(
              {
                clusterFilter: cluster,
                stateFilter,
                visibleUnits: filteredAgents.length,
                activeUnits: activeCount,
                blockedUnits: blockedCount,
                nearMemoryLimit: nearLimitCount,
                mcpConnected,
                selectedAgent: selectedAgent
                  ? { id: selectedAgent.id, designation: selectedAgent.designation, status: selectedAgent.status }
                  : null,
                stressDiagnostics: diagnosticsData,
              },
              null,
              2
            )}
          </pre>
        </div>
      )}

      {/* Main Concentric Orbit Swarm Topology Canvas + Slide-in Node Inspector */}
      <div className="noc-surface rounded-md relative overflow-hidden noc-grid">
        <div className="flex items-center justify-between px-3 py-2 border-b border-white/5 bg-[#080c11]/80">
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400">
            <Radio className="w-3.5 h-3.5 text-cyan-400" />
            <span>CONCENTRIC ORBIT TOPOLOGY · MCP IO BUS CORE</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300 tabular-nums">
              {filteredAgents.length} / {agents.length} Units Visible
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-3 text-[10px] font-mono text-slate-400">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-cyan-400" /> Active ({activeCount})
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-slate-500" /> Idle (
              {agents.length - activeCount - blockedCount})
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-500" /> Blocked ({blockedCount})
            </span>
          </div>
        </div>

        <div className="relative h-[300px] sm:h-[324px] w-full select-none">
          <svg
            data-testid="swarm-topology-svg"
            viewBox="0 0 1040 490"
            className={`w-full h-full ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            <defs>
              <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="activeNodeGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="blockedNodeGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.48" />
                <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
              </radialGradient>
            </defs>

            <g
              transform={`translate(${pan.x + 520 * (1 - zoom)}, ${
                pan.y + 245 * (1 - zoom)
              }) scale(${zoom})`}
            >
              {/* Subtle reference orbital ellipses */}
              <ellipse
                cx={layout.core.x}
                cy={layout.core.y}
                rx={270}
                ry={148}
                fill="none"
                stroke="rgba(148,163,184,0.08)"
                strokeDasharray="4 6"
              />
              <ellipse
                cx={layout.core.x}
                cy={layout.core.y}
                rx={135}
                ry={74}
                fill="none"
                stroke="rgba(6,182,212,0.08)"
              />

              {/* Spokes from MCP IO BUS CORE to cluster hubs */}
              {layout.hubs.map((hub) => {
                const dim = cluster !== "ALL" && cluster !== hub.cluster;
                return (
                  <g key={`spoke-${hub.cluster}`} opacity={dim ? 0.16 : 1}>
                    <line
                      x1={layout.core.x}
                      y1={layout.core.y}
                      x2={hub.x}
                      y2={hub.y}
                      stroke={hub.activeCount > 0 ? "rgba(16,185,129,0.45)" : "rgba(148,163,184,0.18)"}
                      strokeWidth={hub.activeCount > 0 ? 1.5 : 1}
                    />
                    <circle
                      cx={(layout.core.x + hub.x) / 2}
                      cy={(layout.core.y + hub.y) / 2}
                      r={2.5}
                      fill={hub.activeCount > 0 ? "#10b981" : "#475569"}
                    />
                  </g>
                );
              })}

              {/* Cluster orbit rings & spokes to agent nodes */}
              {layout.hubs.map((hub) => {
                const dim = cluster !== "ALL" && cluster !== hub.cluster;
                return (
                  <g key={`ring-${hub.cluster}`} opacity={dim ? 0.14 : 1}>
                    <circle
                      cx={hub.x}
                      cy={hub.y}
                      r={52}
                      fill="none"
                      stroke="rgba(148,163,184,0.12)"
                      strokeDasharray="2 4"
                    />
                    <circle
                      cx={hub.x}
                      cy={hub.y}
                      r={84}
                      fill="none"
                      stroke="rgba(148,163,184,0.07)"
                    />
                  </g>
                );
              })}

              {layout.nodes.map((n) => {
                const visible = filteredIds.has(n.agent.id);
                return (
                  <line
                    key={`edge-${n.agent.id}`}
                    x1={n.hubX}
                    y1={n.hubY}
                    x2={n.x}
                    y2={n.y}
                    stroke={
                      n.agent.status === "active"
                        ? "rgba(6,182,212,0.35)"
                        : n.agent.status === "blocked"
                        ? "rgba(239,68,68,0.35)"
                        : "rgba(148,163,184,0.12)"
                    }
                    strokeWidth={1}
                    opacity={visible ? 1 : 0.08}
                  />
                );
              })}

              {/* Cluster Hubs */}
              {layout.hubs.map((hub) => {
                const dim = cluster !== "ALL" && cluster !== hub.cluster;
                return (
                  <g key={`hub-${hub.cluster}`} opacity={dim ? 0.2 : 1}>
                    <circle
                      cx={hub.x}
                      cy={hub.y}
                      r={14}
                      fill="#0f151d"
                      stroke={hub.activeCount > 0 ? "#06b6d4" : "#334155"}
                      strokeWidth={1.5}
                    />
                    <text
                      x={hub.x}
                      y={hub.y - 20}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                      letterSpacing="0.08em"
                    >
                      {hub.label}
                    </text>
                  </g>
                );
              })}

              {/* Center MCP IO BUS CORE */}
              <g>
                <circle cx={layout.core.x} cy={layout.core.y} r={54} fill="url(#coreGlow)" />
                <circle
                  cx={layout.core.x}
                  cy={layout.core.y}
                  r={24}
                  fill="#0b121b"
                  stroke={mcpConnected ? "#10b981" : "#f59e0b"}
                  strokeWidth={2}
                />
                <circle
                  cx={layout.core.x}
                  cy={layout.core.y}
                  r={6}
                  fill={mcpConnected ? "#10b981" : "#f59e0b"}
                />
                <text
                  x={layout.core.x}
                  y={layout.core.y - 32}
                  textAnchor="middle"
                  fill={mcpConnected ? "#10b981" : "#f59e0b"}
                  fontSize="11"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                  letterSpacing="0.1em"
                >
                  MCP IO BUS CORE
                </text>
              </g>

              {/* 30 Agent Nodes */}
              {layout.nodes.map((n) => {
                const visible = filteredIds.has(n.agent.id);
                const selected = selectedAgentId === n.agent.id;
                const colors = nodeColor(n.agent.status);
                return (
                  <g
                    key={`node-${n.agent.id}`}
                    data-agent-node="true"
                    role="button"
                    tabIndex={visible ? 0 : -1}
                    aria-label={`Inspect Agent #${n.agent.id} ${n.agent.designation} (${n.agent.status})`}
                    onClick={() => {
                      setSelectedAgentId(n.agent.id);
                      setProbeResult(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedAgentId(n.agent.id);
                        setProbeResult(null);
                      }
                    }}
                    className="cursor-pointer outline-none"
                    opacity={visible ? 1 : 0.12}
                  >
                    {n.agent.status === "active" && (
                      <circle cx={n.x} cy={n.y} r={19} fill="url(#activeNodeGlow)" />
                    )}
                    {n.agent.status === "blocked" && (
                      <circle cx={n.x} cy={n.y} r={19} fill="url(#blockedNodeGlow)" />
                    )}
                    {selected && (
                      <circle
                        cx={n.x}
                        cy={n.y}
                        r={15}
                        fill="none"
                        stroke="#06b6d4"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      cx={n.x}
                      cy={n.y}
                      r={9}
                      fill={colors.fill}
                      stroke={colors.stroke}
                      strokeWidth={selected ? 2.2 : 1.5}
                    />
                    <text
                      x={n.x}
                      y={n.y + 3}
                      textAnchor="middle"
                      fill="#e2e8f0"
                      fontSize="7.5"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                    >
                      {n.agent.id}
                    </text>
                    <title>
                      #{n.agent.id} {n.agent.designation} ({n.agent.division}) — {n.agent.status.toUpperCase()}
                    </title>
                  </g>
                );
              })}
            </g>
          </svg>

          {/* Floating Selected Agent Inspector Card */}
          {selectedAgent && (
            <div className="absolute top-3 right-3 w-72 max-w-[calc(100%-1.5rem)] bg-[#0b0f14]/95 backdrop-blur border border-cyan-500/35 rounded-md p-3 shadow-2xl space-y-2.5 z-10">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-cyan-400 font-bold">
                      #{selectedAgent.id}
                    </span>
                    <span className="text-xs font-semibold text-slate-100 leading-tight">
                      {selectedAgent.designation}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    {selectedAgent.division} · {getAgentCluster(selectedAgent.division)}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close agent inspector"
                  onClick={() => setSelectedAgentId(null)}
                  className="p-1 text-slate-500 hover:text-slate-200 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-[11px] text-slate-300 leading-relaxed">
                {selectedAgent.responsibility}
              </p>

              <div className="grid grid-cols-2 gap-2 text-[10px] font-mono bg-[#06080b] border border-white/5 rounded p-2">
                <div>
                  <span className="text-slate-500 block">STATUS</span>
                  <span
                    className={
                      selectedAgent.status === "active"
                        ? "text-cyan-400 font-semibold uppercase"
                        : selectedAgent.status === "blocked"
                        ? "text-red-400 font-semibold uppercase"
                        : "text-slate-300 uppercase"
                    }
                  >
                    {selectedAgent.status}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">24H MEMORY</span>
                  <span className="text-slate-200 tabular-nums">
                    {selectedAgent.messageCount} / 20 msgs
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-500 block">MCP SERVERS</span>
                  <span className="text-emerald-300">
                    {selectedAgent.mcpServers.join(", ")}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onActivateAgent(selectedAgent.id)}
                  className="px-2 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Play className="w-3 h-3" /> Activate
                </button>
                <button
                  type="button"
                  onClick={() => onCycleAgent(selectedAgent.id)}
                  className="px-2 py-1.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" /> Cycle
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSetAgentStatus(
                      selectedAgent.id,
                      selectedAgent.status === "blocked" ? "idle" : "blocked"
                    )
                  }
                  className="px-2 py-1.5 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Ban className="w-3 h-3" />
                  {selectedAgent.status === "blocked" ? "Unblock" : "Quarantine"}
                </button>
                <button
                  type="button"
                  disabled={probeLoading}
                  onClick={() => handleProbe(selectedAgent)}
                  className="px-2 py-1.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
                >
                  <Cpu className="w-3 h-3" />
                  {probeLoading ? "Probing..." : "Zeno Probe"}
                </button>
              </div>

              {probeResult && (
                <div className="text-[10px] font-mono text-emerald-300 bg-emerald-950/30 border border-emerald-500/25 rounded p-2 break-words">
                  {probeResult}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 6 KPI Telemetry Cards (matches UACP v5 screenshot) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            ACTIVE SWARM
          </div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {activeCount} / {agents.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Governed agent units</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            QUANTUM FIDELITY
          </div>
          <div className="text-lg font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            {telemetry ? `${telemetry.fidelity.toFixed(2)}%` : "99.12%"}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Zeno coherence lock</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            ZENO CYCLES
          </div>
          <div className="text-lg font-mono font-bold text-amber-400 mt-1 tabular-nums">
            {telemetry ? telemetry.zeno_cycles.toLocaleString() : "740"}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Interrogation probes</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            MEMORY WATCH
          </div>
          <div className="text-lg font-mono font-bold text-cyan-400 mt-1 tabular-nums">
            {nearLimitCount} Pending
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">24h cycle consolidation</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            TOTAL EXECUTED
          </div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {totalExecuted.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Governed kernel ops</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            CORE UPTIME
          </div>
          <div className="text-lg font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {formatUptime(uptimeSeconds)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Control plane online</div>
        </div>
      </div>

      {/* Bottom Split Panel: MCP IO SYSCON STREAM + MANUAL PILOT INJECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Live MCP IO Syscon Stream */}
        <section className="lg:col-span-7 noc-surface rounded-md flex flex-col min-h-[210px] max-h-[245px]">
          <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-slate-200 tracking-wider">
              <Terminal className="w-3.5 h-3.5 text-cyan-400" />
              <span>MCP IO SYSCON STREAM</span>
            </div>
            <span className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-400 uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              LIVE STREAMING
            </span>
          </div>

          <div className="p-3 overflow-y-auto custom-scrollbar space-y-1.5 font-mono text-[11px] flex-1">
            {sysconEntries.length === 0 ? (
              <div className="text-slate-500">Awaiting kernel events...</div>
            ) : (
              sysconEntries.slice(0, 40).map((entry) => (
                <div key={entry.id} className="flex items-start gap-2 leading-relaxed">
                  <span className="text-slate-500 shrink-0 tabular-nums">
                    [{formatTime(entry.timestamp)}]
                  </span>
                  <span className={`shrink-0 font-semibold ${sourceColor(entry.source)}`}>
                    [{entry.source}]
                  </span>
                  <span
                    className={
                      entry.level === "error"
                        ? "text-red-300"
                        : entry.level === "success"
                        ? "text-emerald-200"
                        : entry.level === "warn"
                        ? "text-amber-200"
                        : "text-slate-300"
                    }
                  >
                    {entry.message}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Right: Manual Pilot Injection */}
        <section className="lg:col-span-5 noc-surface rounded-md p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-mono font-semibold text-slate-200 tracking-wider uppercase">
                MANUAL PILOT INJECTION
              </h2>
              <span className="text-[10px] font-mono text-cyan-400">
                ArbiterOS · SEKED · SAIQ
              </span>
            </div>

            <form onSubmit={handlePilotSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="pilot-intent-input"
                  className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1"
                >
                  MANUAL SWARM EXECUTION INTENT
                </label>
                <input
                  id="pilot-intent-input"
                  type="text"
                  value={intent}
                  onChange={(e) => setIntent(e.target.value)}
                  placeholder="E.g., Flush secondary caches or test shell_exec block..."
                  className="w-full bg-[#06080b] border border-white/15 rounded px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="pilot-sandbox-select"
                    className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1"
                  >
                    GOVERNANCE POLICY SANDBOX
                  </label>
                  <select
                    id="pilot-sandbox-select"
                    value={policySandbox}
                    onChange={(e) => setPolicySandbox(e.target.value as PolicySandbox)}
                    className="w-full bg-[#06080b] border border-white/15 rounded px-2.5 py-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    {SANDBOX_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pilot-agent-select"
                    className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1"
                  >
                    TARGET UNIT (AUTO OR PINNED)
                  </label>
                  <select
                    id="pilot-agent-select"
                    value={targetAgentId}
                    onChange={(e) => setTargetAgentId(e.target.value)}
                    className="w-full bg-[#06080b] border border-white/15 rounded px-2.5 py-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
                  >
                    <option value="">Auto-Route by Intent</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        #{a.id} {a.designation}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {injectError && (
                <p className="text-[11px] font-mono text-red-400" role="alert">
                  {injectError}
                </p>
              )}

              <button
                type="submit"
                disabled={injecting}
                className="w-full py-2 px-3 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                {injecting ? "Enforcing Governance..." : "Inject Governed Intent"}
              </button>
            </form>
          </div>

          {lastInjection && (
            <div
              data-testid="pilot-verdict-banner"
              className={`mt-3 rounded border p-2.5 text-[11px] font-mono space-y-1 ${
                lastInjection.verdict.allowed && lastInjection.frame
                  ? "bg-emerald-950/25 border-emerald-500/35 text-emerald-200"
                  : "bg-red-950/25 border-red-500/40 text-red-200"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  {lastInjection.verdict.allowed && lastInjection.frame ? (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                  )}
                  {lastInjection.verdict.allowed && lastInjection.frame ? "ALLOWED" : "BLOCKED"} ·{" "}
                  {lastInjection.sekedOutput.state}
                </span>
                <span className="text-[10px] text-slate-300">
                  #{lastInjection.agentId} {lastInjection.agentDesignation}
                </span>
              </div>
              <div className="text-[10px] text-slate-300">
                SAIQ: <strong className="uppercase">{lastInjection.saiqDecision.routingDecision}</strong>
                {lastInjection.frame
                  ? ` · Sealed Frame ${lastInjection.frame.frameId.slice(0, 8)}`
                  : ` · ${lastInjection.verdict.taintReport.reason || lastInjection.saiqDecision.reason}`}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
