import React, { useEffect, useMemo, useState } from "react";
import { Play, Pause, Square, RefreshCw, Ban, Search, Database, Radio, ShieldCheck } from "lucide-react";
import type { AgentDefinition, MemoryCycle, PolicySandbox, SwarmCluster } from "../types";
import { filterSwarmAgents, getAgentCluster } from "../core/swarm";
import { AmbientIntervention } from "./AmbientIntervention";

interface AutonomousRunView {
  id: string;
  goal: string;
  model: string;
  sandbox: PolicySandbox;
  status: "running" | "paused" | "killed" | "awaiting_approval" | "completed";
  tokenCount: number;
  costUsd: number;
  sha256Hash: string;
  pqcAttestation?: { algorithm: string; mlDsa65SignatureBytes: number };
  approvalId?: string;
  approvalState: "none" | "pending" | "denied" | "verified_out_of_band";
  createdAt: string;
}

interface ApprovalEscalationView {
  id: string;
  runId?: string;
  source: string;
  category: "QUARANTINE" | "BUDGET_STAKE_LIMIT";
  action: string;
  reason: string;
  status: "pending" | "denied" | "attested";
  verificationState: "NOT_VERIFIED" | "VERIFIED_OUT_OF_BAND";
  requestedAt: string;
}

interface RunsLedgerPanelProps {
  agents: AgentDefinition[];
  memoryCycles: MemoryCycle[];
  onActivateAgent: (id: number) => Promise<void>;
  onCycleAgent: (id: number) => Promise<void>;
  onSetAgentStatus: (id: number, status: AgentDefinition["status"]) => Promise<void>;
}

const CLUSTERS: ("ALL" | SwarmCluster)[] = ["ALL", "ENG", "OPS", "RES", "REV", "GRO"];

export function RunsLedgerPanel({
  agents,
  memoryCycles,
  onActivateAgent,
  onCycleAgent,
  onSetAgentStatus,
}: RunsLedgerPanelProps) {
  const [query, setQuery] = useState("");
  const [cluster, setCluster] = useState<"ALL" | SwarmCluster>("ALL");
  const [stateFilter, setStateFilter] = useState<"ALL" | "active" | "idle" | "blocked">("ALL");

  // Live Autonomous Runs + Event-Driven SSE (/api/agent-updates) + Fail-Closed Approvals
  const [runs, setRuns] = useState<AutonomousRunView[]>([]);
  const [approvals, setApprovals] = useState<ApprovalEscalationView[]>([]);
  const [sseConnected, setSseConnected] = useState(false);
  const [runGoal, setRunGoal] = useState("");
  const [runSandbox, setRunSandbox] = useState<PolicySandbox>("STANDARD-GOVERNANCE");
  const [launchingRun, setLaunchingRun] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/runs").then((r) => (r.ok ? r.json() : { runs: [] })),
      fetch("/api/approvals").then((r) => (r.ok ? r.json() : { approvals: [] })),
    ])
      .then(([rData, aData]) => {
        if (Array.isArray(rData.runs)) setRuns(rData.runs);
        if (Array.isArray(aData.approvals)) setApprovals(aData.approvals);
      })
      .catch(() => {});

    const es = new EventSource("/api/agent-updates");
    es.addEventListener("connected", () => setSseConnected(true));
    es.addEventListener("run_update", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        const updated = parsed.payload as AutonomousRunView;
        setRuns((prev) => {
          const exists = prev.some((r) => r.id === updated.id);
          return exists ? prev.map((r) => (r.id === updated.id ? updated : r)) : [updated, ...prev].slice(0, 40);
        });
      } catch {
        // ignore malformed SSE packet
      }
    });
    es.addEventListener("approval_required", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        const rec = parsed.payload as ApprovalEscalationView;
        setApprovals((prev) =>
          prev.some((a) => a.id === rec.id) ? prev : [rec, ...prev].slice(0, 50)
        );
      } catch {
        // ignore
      }
    });
    es.addEventListener("approval_updated", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data);
        const rec = parsed.payload as ApprovalEscalationView;
        setApprovals((prev) => prev.map((a) => (a.id === rec.id ? rec : a)));
      } catch {
        // ignore
      }
    });
    es.onerror = () => setSseConnected(false);

    return () => {
      es.close();
    };
  }, []);

  const handleLaunchRun = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = runGoal.trim();
    if (!trimmed || launchingRun) return;
    setLaunchingRun(true);
    try {
      const res = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: trimmed, sandbox: runSandbox }),
      });
      if (res.ok) {
        const created = (await res.json()) as AutonomousRunView;
        setRuns((prev) => (prev.some((r) => r.id === created.id) ? prev : [created, ...prev]));
        setRunGoal("");
        if (created.approvalId) {
          const aRes = await fetch("/api/approvals");
          if (aRes.ok) {
            const aData = await aRes.json();
            if (Array.isArray(aData.approvals)) setApprovals(aData.approvals);
          }
        }
      }
    } finally {
      setLaunchingRun(false);
    }
  };

  const handleRunAction = async (id: string, action: "pause" | "resume" | "kill") => {
    const res = await fetch(`/api/runs/${id}/${action}`, { method: "POST" });
    if (res.ok) {
      const updated = (await res.json()) as AutonomousRunView;
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
  };

  const handleDenyApproval = async (approvalId: string) => {
    const res = await fetch(`/api/approvals/${approvalId}/deny`, { method: "POST" });
    if (res.ok) {
      const updated = (await res.json()) as ApprovalEscalationView;
      setApprovals((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    }
  };

  const pendingApproval = approvals.find((a) => a.status === "pending") ?? null;

  const filtered = useMemo(
    () => filterSwarmAgents(agents, { query, cluster, state: stateFilter }),
    [agents, query, cluster, stateFilter]
  );

  const activeCount = agents.filter((a) => a.status === "active").length;
  const blockedCount = agents.filter((a) => a.status === "blocked").length;
  const nearLimit = agents.filter((a) => a.messageCount >= 18 && a.messageCount < 20).length;
  const atLimit = agents.filter((a) => a.messageCount >= 20).length;

  const memoryActiveAgents = useMemo(
    () => [...agents].filter((a) => a.messageCount > 0).sort((a, b) => b.messageCount - a.messageCount),
    [agents]
  );

  return (
    <div className="space-y-5">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">TOTAL WORKFORCE</div>
          <div className="text-xl font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {agents.length}
          </div>
          <div className="text-[11px] text-slate-500">18 autonomous divisions</div>
        </div>
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">ACTIVE AGENTS</div>
          <div className="text-xl font-mono font-bold text-cyan-400 mt-1 tabular-nums">
            {activeCount}
          </div>
          <div className="text-[11px] text-slate-500">Live execution loops</div>
        </div>
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">QUARANTINED</div>
          <div className="text-xl font-mono font-bold text-red-400 mt-1 tabular-nums">
            {blockedCount}
          </div>
          <div className="text-[11px] text-slate-500">ArbiterOS blocked</div>
        </div>
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">NEAR 24H LIMIT</div>
          <div className="text-xl font-mono font-bold text-amber-400 mt-1 tabular-nums">
            {nearLimit}
          </div>
          <div className="text-[11px] text-slate-500">18–19 / 20 messages</div>
        </div>
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">CYCLES COMPLETED</div>
          <div className="text-xl font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            {memoryCycles.length + atLimit}
          </div>
          <div className="text-[11px] text-slate-500">Zero context rot</div>
        </div>
      </div>

      {/* Autonomous Run Control Plane (Live SSE + Pause/Resume/Kill + Fail-Closed Escalation) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section
          data-testid="autonomous-runs-panel"
          className="xl:col-span-7 noc-surface rounded-md p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
                Autonomous Runs Control Plane ({runs.length})
              </h2>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                sseConnected
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-300"
              }`}
            >
              {sseConnected ? "SSE /api/agent-updates LIVE" : "SSE CONNECTING"}
            </span>
          </div>

          <form onSubmit={handleLaunchRun} className="flex flex-wrap gap-2">
            <input
              type="text"
              aria-label="Autonomous run goal"
              value={runGoal}
              onChange={(e) => setRunGoal(e.target.value)}
              placeholder="Launch governed autonomous run (e.g., Rebalance swarm proofs)..."
              className="flex-1 min-w-[200px] bg-[#06080b] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <select
              aria-label="Autonomous run policy sandbox"
              value={runSandbox}
              onChange={(e) => setRunSandbox(e.target.value as PolicySandbox)}
              className="bg-[#06080b] border border-white/15 rounded px-2 py-1.5 text-[11px] font-mono text-slate-200"
            >
              <option value="STANDARD-GOVERNANCE">STANDARD-GOVERNANCE</option>
              <option value="STRICT-TAINT-ZERO-EGRESS">STRICT-TAINT-ZERO-EGRESS</option>
              <option value="SEC-BUDGET-CAP-MAX">SEC-BUDGET-CAP-MAX</option>
              <option value="HIGH-RISK-COUNCIL-GATE">HIGH-RISK-COUNCIL-GATE (Escalates)</option>
            </select>
            <button
              type="submit"
              disabled={launchingRun || !runGoal.trim()}
              className="px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-xs uppercase disabled:opacity-40"
            >
              {launchingRun ? "Starting..." : "Start Run"}
            </button>
          </form>

          <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
            {runs.length === 0 ? (
              <div className="bg-[#06080b] border border-white/10 rounded p-3 text-center text-[11px] font-mono text-slate-500">
                No autonomous runs launched yet. Start a run above or via CLI (<span className="text-cyan-400">run start &lt;goal&gt;</span>).
              </div>
            ) : (
              runs.map((run) => (
                <div
                  key={run.id}
                  data-testid="autonomous-run-row"
                  className="bg-[#06080b] border border-white/10 rounded p-2.5 space-y-1.5 font-mono text-[11px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-cyan-400 font-semibold">{run.id.slice(0, 8)}</span>
                      <span className="text-slate-100 truncate">{run.goal}</span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] uppercase shrink-0 ${
                        run.status === "running"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : run.status === "paused"
                          ? "bg-amber-500/15 text-amber-300"
                          : run.status === "awaiting_approval"
                          ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
                          : "bg-red-500/15 text-red-300"
                      }`}
                    >
                      {run.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-3 h-3 text-emerald-400" />
                      {run.model} · {run.tokenCount} tok · ${run.costUsd.toFixed(4)} ·{" "}
                      {run.pqcAttestation?.algorithm ?? "ML-DSA-65+Ed25519"} · sha256:{run.sha256Hash.slice(0, 10)}…
                    </span>
                    <div className="flex items-center gap-1">
                      {run.status === "running" && (
                        <button
                          type="button"
                          onClick={() => handleRunAction(run.id, "pause")}
                          className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center gap-1"
                        >
                          <Pause className="w-2.5 h-2.5" /> Pause
                        </button>
                      )}
                      {run.status === "paused" && (
                        <button
                          type="button"
                          onClick={() => handleRunAction(run.id, "resume")}
                          className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 flex items-center gap-1"
                        >
                          <Play className="w-2.5 h-2.5" /> Resume
                        </button>
                      )}
                      {run.status !== "killed" && (
                        <button
                          type="button"
                          onClick={() => handleRunAction(run.id, "kill")}
                          className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-red-300 flex items-center gap-1"
                        >
                          <Square className="w-2.5 h-2.5" /> Kill
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Live Fail-Closed AmbientIntervention Escalation Gate */}
        <div className="xl:col-span-5">
          <AmbientIntervention
            request={
              pendingApproval
                ? {
                    id: pendingApproval.id,
                    source: `${pendingApproval.source} [${pendingApproval.category}]`,
                    action: pendingApproval.action,
                    reason: `${pendingApproval.reason} — Out-of-band CLI sign-off: approvals attest ${pendingApproval.id}`,
                    requestedAt: pendingApproval.requestedAt,
                  }
                : null
            }
            onDeny={(id) => {
              if (pendingApproval && id === pendingApproval.id) {
                handleDenyApproval(id);
              }
            }}
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="noc-surface rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search 30-agent workforce"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search designation, division, MCP..."
              className="w-full bg-[#06080b] border border-white/10 rounded pl-8 pr-3 py-1.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            {CLUSTERS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCluster(c)}
                className={`px-2 py-1 text-[11px] font-mono rounded whitespace-nowrap ${
                  cluster === c
                    ? "bg-cyan-500 text-slate-950 font-semibold"
                    : "bg-[#06080b] text-slate-400 border border-white/10 hover:text-slate-200"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <select
          aria-label="Filter workforce by status"
          value={stateFilter}
          onChange={(e) =>
            setStateFilter(e.target.value as "ALL" | "active" | "idle" | "blocked")
          }
          className="bg-[#06080b] border border-white/10 rounded px-2.5 py-1.5 text-[11px] font-mono text-slate-200"
        >
          <option value="ALL">ALL STATES</option>
          <option value="active">ACTIVE</option>
          <option value="idle">IDLE</option>
          <option value="blocked">BLOCKED</option>
        </select>
      </div>

      {/* 30-Agent Workforce Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((agent) => {
          const pct = Math.min(100, Math.round((agent.messageCount / 20) * 100));
          const agentCluster = getAgentCluster(agent.division);
          return (
            <div
              key={agent.id}
              className="noc-surface rounded-md p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-cyan-400">
                        #{agent.id}
                      </span>
                      <span className="text-xs font-semibold text-slate-100">
                        {agent.designation}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                      {agent.division} · {agentCluster}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold shrink-0 ${
                      agent.status === "active"
                        ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                        : agent.status === "blocked"
                        ? "bg-red-500/15 text-red-300 border border-red-500/30"
                        : "bg-white/5 text-slate-400 border border-white/10"
                    }`}
                  >
                    {agent.status}
                  </span>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {agent.responsibility}
                </p>

                <div className="text-[10px] font-mono text-slate-500">
                  MCP: <span className="text-emerald-300">{agent.mcpServers.join(", ")}</span>
                </div>
              </div>

              <div className="space-y-2.5">
                {/* 24-Hour Memory Progress Bar */}
                <div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1">
                    <span>24H MEMORY WINDOW</span>
                    <span className="tabular-nums text-slate-200">{agent.messageCount}/20</span>
                  </div>
                  <div className="h-1.5 rounded bg-[#06080b] overflow-hidden border border-white/5">
                    <div
                      className={`h-full transition-all ${
                        agent.messageCount >= 18 ? "bg-amber-400" : "bg-cyan-500"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onActivateAgent(agent.id)}
                    aria-label={`Activate Agent #${agent.id} ${agent.designation}`}
                    className="flex-1 py-1.5 px-2 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <Play className="w-3 h-3" /> Activate
                  </button>
                  <button
                    type="button"
                    onClick={() => onCycleAgent(agent.id)}
                    aria-label={`Run memory cycle for Agent #${agent.id} ${agent.designation}`}
                    className="flex-1 py-1.5 px-2 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-[11px] font-mono flex items-center justify-center gap-1 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" /> Cycle
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSetAgentStatus(agent.id, agent.status === "blocked" ? "idle" : "blocked")
                    }
                    aria-label={`${
                      agent.status === "blocked" ? "Unblock" : "Block"
                    } Agent #${agent.id} ${agent.designation}`}
                    className="py-1.5 px-2 rounded bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[11px] font-mono flex items-center justify-center whitespace-nowrap"
                  >
                    <Ban className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 24-Hour Memory Cycle Ledger */}
      <section className="noc-surface rounded-md p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
              24-Hour Memory Cycle · Compression & Eviction Log
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            Compress → Evict → Reload at 20 msgs
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#06080b] border border-white/10 rounded p-3 space-y-2">
            <div className="text-[11px] font-mono text-slate-400 uppercase">
              Active Context Windows ({memoryActiveAgents.length})
            </div>
            {memoryActiveAgents.length === 0 ? (
              <p className="text-xs text-slate-500 font-mono">
                No agents have accumulated messages yet. Click Activate or Cycle on any agent above.
              </p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                {memoryActiveAgents.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 text-xs font-mono">
                    <span className="text-slate-200 truncate">
                      #{a.id} {a.designation}
                    </span>
                    <span className="text-cyan-400 tabular-nums shrink-0">{a.messageCount}/20</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#06080b] border border-white/10 rounded p-3 space-y-2">
            <div className="text-[11px] font-mono text-slate-400 uppercase">
              Completed Consolidations ({memoryCycles.length})
            </div>
            {memoryCycles.length === 0 ? (
              <p className="text-xs text-slate-500 font-mono">
                Consolidation triggers automatically when an agent reaches 20 messages.
              </p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                {memoryCycles.map((c, i) => (
                  <div
                    key={`${c.agentId}-${c.storedAt}-${i}`}
                    className="border border-white/5 rounded p-2 text-[11px] font-mono"
                  >
                    <div className="flex items-center justify-between text-emerald-400">
                      <span>Agent #{c.agentId} · {c.phase.toUpperCase()}</span>
                      <span className="text-slate-500">{c.messageCount} msgs</span>
                    </div>
                    <div className="text-slate-300 mt-0.5">{c.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
