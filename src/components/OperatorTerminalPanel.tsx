import React, { useEffect, useState, useRef, useMemo } from "react";
import {
  Terminal,
  Send,
  Wrench,
  Sparkles,
  Play,
  CheckCircle2,
  XCircle,
  Loader2,
  Trash2,
  BookOpen,
  History,
  Braces,
  Copy,
  Check,
} from "lucide-react";
import {
  findCliAutocomplete,
  type CliCommandSpec,
} from "../core/cli-engine";
import type { MCPToolDescriptor } from "../types";

export interface StreamedJobStage {
  stage: string;
  status: "pending" | "running" | "done" | "blocked";
  detail: string;
  timestamp: string;
}

export interface StreamedJobRecord {
  id: string;
  goal: string;
  status: "running" | "completed" | "halted";
  stages: StreamedJobStage[];
  frameId?: string;
  startedAt: string;
  completedAt?: string;
}

type CliLineTag =
  | "CLI"
  | "API"
  | "UACP"
  | "MCP"
  | "ARBITEROS"
  | "VEKLOM"
  | "OK"
  | "WARN"
  | "ERR"
  | "SYS";

interface CliOutputLine {
  tag: CliLineTag;
  text: string;
}

interface CliTranscriptBlock {
  id: string;
  command: string;
  exitCode: number;
  httpStatus?: number;
  durationMs: number;
  lines: CliOutputLine[];
  data?: unknown;
  timestamp: string;
}

interface OperatorTerminalPanelProps {
  mcpConnected: boolean;
  jobs: StreamedJobRecord[];
  onStartStreamJob: (goal: string) => Promise<void>;
}

const DEFAULT_TOOL_ARGS: Record<string, Record<string, unknown>> = {
  verify_remote_state: { target_id: "swarm_core_node", zeno_cycles: 512 },
  prune_reasoning_branch: { branch_id: "branch-alpha-04", risk_score: 0.72 },
  exec_llm_inference: { prompt: "Summarize ArbiterOS taint policy invariants", model: "gemini-4-hydrogen" },
  get_cost_prediction: { model: "gemini-4-hydrogen", tokens: 2400 },
  content_safety_scan: { text: "Verify standard swarm telemetry snapshot" },
  get_system_status: {},
};

const PROVIDERS = [
  { id: "google", label: "Google Gemini (gemini-4-hydrogen)" },
  { id: "openai", label: "OpenAI (gpt-4o)" },
  { id: "anthropic", label: "Anthropic (Claude 3.5 Sonnet)" },
  { id: "groq", label: "Groq LPU (Llama 3.1 70B)" },
  { id: "deepseek", label: "DeepSeek (deepseek-chat)" },
  { id: "ollama", label: "Local Ollama (llama3)" },
];

const QUICK_CLI_COMMANDS = [
  "help",
  "status",
  "veklom-tui",
  "vchip status",
  "vchip falsify",
  "vchip proofs",
  "gpc demo",
  "abide status",
  "cappo dispose plan-ir-1fd96aab",
  "pqc handshake",
  "pqc merkle",
  "api get /api/health",
  "run start Audit PQC proof ledger",
  "approvals",
  "skies ready",
  "vek-asd audit",
  "activecore status",
  "agents active",
  "pilot Flush secondary caches safely",
  "pilot shell_exec rm -rf /var/secrets",
  "mcp call get_system_status {}",
  "council status",
  "signals list",
];

const WELCOME_BLOCK: CliTranscriptBlock = {
  id: "boot-banner",
  command: "boot --uacp-v5",
  exitCode: 0,
  durationMs: 0,
  timestamp: new Date().toISOString(),
  lines: [
    {
      tag: "UACP",
      text: "VEKLOM SOVEREIGN OPERATOR CLI // LIVE SERVER EXEC (POST /api/cli/exec)",
    },
    {
      tag: "SYS",
      text: "Full API GET/POST lifecycle · Sovereign bins (veklom, veklom-tui, skies, vek-asd, activecore) · ArrowUp/Down history · Tab autocomplete · Ctrl+L clear.",
    },
  ],
};

export function OperatorTerminalPanel({
  mcpConnected,
  jobs,
  onStartStreamJob,
}: OperatorTerminalPanelProps) {
  // 1. Live Server-Executed CLI State
  const [cliInput, setCliInput] = useState("");
  const [cliBlocks, setCliBlocks] = useState<CliTranscriptBlock[]>([WELCOME_BLOCK]);
  const [cliRunning, setCliRunning] = useState(false);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [catalog, setCatalog] = useState<CliCommandSpec[]>([]);
  const [showCatalog, setShowCatalog] = useState(false);
  const [expandedJsonIds, setExpandedJsonIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const cliEndRef = useRef<HTMLDivElement>(null);
  const cliInputRef = useRef<HTMLInputElement>(null);

  // 2. Strategic Intent Console (Multi-provider /api/cognitive/orchestrate)
  const [provider, setProvider] = useState("google");
  const [intentPrompt, setIntentPrompt] = useState("");
  const [orchestrating, setOrchestrating] = useState(false);
  const [orchestrationResult, setOrchestrationResult] = useState<string | null>(null);
  const [orchestrationError, setOrchestrationError] = useState<string | null>(null);

  // 3. Async Governed Job Runner (streamExecution over WebSocket)
  const [jobGoal, setJobGoal] = useState("");
  const [startingJob, setStartingJob] = useState(false);

  // 4. Live MCP Tool Runner (quantum-uacp-server)
  const [mcpTools, setMcpTools] = useState<MCPToolDescriptor[]>([]);
  const [selectedTool, setSelectedTool] = useState("get_system_status");
  const [toolArgsJson, setToolArgsJson] = useState("{}");
  const [runningTool, setRunningTool] = useState(false);
  const [toolOutput, setToolOutput] = useState<string | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);

  const autocompleteMatches = useMemo(() => findCliAutocomplete(cliInput), [cliInput]);

  useEffect(() => {
    cliEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [cliBlocks]);

  // Load live command catalog and server command history on mount
  useEffect(() => {
    fetch("/api/cli/commands")
      .then((r) => (r.ok ? r.json() : { commands: [] }))
      .then((d) => {
        if (Array.isArray(d.commands)) setCatalog(d.commands);
      })
      .catch(() => {});

    fetch("/api/cli/history")
      .then((r) => (r.ok ? r.json() : { history: [] }))
      .then((d) => {
        if (Array.isArray(d.history)) {
          const cmds = d.history
            .map((h: { command?: string }) => h.command)
            .filter((c: unknown): c is string => typeof c === "string" && c.length > 0);
          if (cmds.length > 0) setCommandHistory(cmds);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!mcpConnected) return;
    fetch("/api/mcp/tools")
      .then((r) => (r.ok ? r.json() : { tools: [] }))
      .then((data) => {
        const list: MCPToolDescriptor[] = data.tools || [];
        setMcpTools(list);
        if (list.length > 0 && !list.some((t) => t.name === selectedTool)) {
          const first = list[0].name;
          setSelectedTool(first);
          setToolArgsJson(JSON.stringify(DEFAULT_TOOL_ARGS[first] ?? {}, null, 2));
        }
      })
      .catch(() => {});
  }, [mcpConnected]);

  const executeLiveCli = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || cliRunning) return;

    setCliRunning(true);
    setHistoryCursor(-1);
    setCommandHistory((prev) => [trimmed, ...prev.filter((c) => c !== trimmed)].slice(0, 60));

    try {
      const res = await fetch("/api/cli/exec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command: trimmed }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setCliBlocks((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            command: trimmed,
            exitCode: res.status,
            httpStatus: res.status,
            durationMs: 0,
            timestamp: new Date().toISOString(),
            lines: [
              {
                tag: "ERR",
                text: payload.message || payload.error || `CLI request failed (HTTP ${res.status})`,
              },
            ],
          },
        ]);
        return;
      }

      if (payload.clear) {
        setCliBlocks([
          {
            ...WELCOME_BLOCK,
            id: `cleared-${Date.now()}`,
            timestamp: new Date().toISOString(),
          },
        ]);
        setExpandedJsonIds({});
        return;
      }

      const block: CliTranscriptBlock = {
        id: payload.id || `cmd-${Date.now()}`,
        command: payload.command || trimmed,
        exitCode: typeof payload.exitCode === "number" ? payload.exitCode : 0,
        httpStatus: payload.httpStatus,
        durationMs: typeof payload.durationMs === "number" ? payload.durationMs : 0,
        lines: Array.isArray(payload.lines) ? payload.lines : [],
        data: payload.data,
        timestamp: payload.timestamp || new Date().toISOString(),
      };
      setCliBlocks((prev) => [...prev.slice(-40), block]);
    } catch (err: unknown) {
      setCliBlocks((prev) => [
        ...prev,
        {
          id: `neterr-${Date.now()}`,
          command: trimmed,
          exitCode: 1,
          durationMs: 0,
          timestamp: new Date().toISOString(),
          lines: [
            {
              tag: "ERR",
              text: `Network error executing CLI command: ${err instanceof Error ? err.message : String(err)}`,
            },
          ],
        },
      ]);
    } finally {
      setCliRunning(false);
      cliInputRef.current?.focus();
    }
  };

  const handleCliSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = cliInput;
    setCliInput("");
    executeLiveCli(cmd);
  };

  const handleCliKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      executeLiveCli("clear");
      return;
    }
    if (e.key === "Tab" && autocompleteMatches.length > 0) {
      e.preventDefault();
      setCliInput(autocompleteMatches[0]);
      return;
    }
    if (e.key === "ArrowUp") {
      if (commandHistory.length === 0) return;
      e.preventDefault();
      const next = Math.min(historyCursor + 1, commandHistory.length - 1);
      setHistoryCursor(next);
      setCliInput(commandHistory[next]);
      return;
    }
    if (e.key === "ArrowDown") {
      if (historyCursor <= -1) return;
      e.preventDefault();
      const next = historyCursor - 1;
      setHistoryCursor(next);
      setCliInput(next >= 0 ? commandHistory[next] : "");
    }
  };

  const toggleJsonInspector = (id: string) => {
    setExpandedJsonIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyJson = async (id: string, payload: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600);
    } catch {
      // Clipboard API may be unavailable in restricted frames
    }
  };

  const handleOrchestrate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = intentPrompt.trim();
    if (!trimmed) {
      setOrchestrationError("Enter a strategic intent prompt before dispatching.");
      return;
    }
    setOrchestrationError(null);
    setOrchestrationResult(null);
    setOrchestrating(true);
    try {
      const res = await fetch("/api/cognitive/orchestrate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "operator",
          "x-agent-confidence": "1.0",
          "x-user-credits": "9999",
        },
        body: JSON.stringify({ prompt: trimmed, provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOrchestrationError(data.error || data.details || `Request failed (${res.status})`);
      } else {
        setOrchestrationResult(JSON.stringify(data.result, null, 2));
      }
    } catch (err: unknown) {
      setOrchestrationError(err instanceof Error ? err.message : "Network error");
    } finally {
      setOrchestrating(false);
    }
  };

  const handleStartJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = jobGoal.trim();
    if (!trimmed) return;
    setStartingJob(true);
    try {
      await onStartStreamJob(trimmed);
      setJobGoal("");
    } finally {
      setStartingJob(false);
    }
  };

  const handleToolChange = (name: string) => {
    setSelectedTool(name);
    setToolArgsJson(JSON.stringify(DEFAULT_TOOL_ARGS[name] ?? {}, null, 2));
    setToolOutput(null);
    setToolError(null);
  };

  const handleRunMcpTool = async () => {
    setToolError(null);
    setToolOutput(null);
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(toolArgsJson || "{}");
    } catch {
      setToolError("Arguments must be valid JSON.");
      return;
    }
    setRunningTool(true);
    try {
      const res = await fetch("/api/mcp/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: selectedTool, arguments: parsedArgs }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToolError(data.error || "Tool invocation failed");
      } else {
        setToolOutput(JSON.stringify(data.result, null, 2));
      }
    } catch (err: unknown) {
      setToolError(err instanceof Error ? err.message : "Network error");
    } finally {
      setRunningTool(false);
    }
  };

  const tagColor = (tag: CliLineTag) => {
    switch (tag) {
      case "UACP":
        return "text-cyan-400";
      case "API":
        return "text-sky-400";
      case "MCP":
        return "text-emerald-400";
      case "OK":
        return "text-emerald-400";
      case "VEKLOM":
        return "text-teal-300";
      case "CLI":
        return "text-indigo-300";
      case "WARN":
        return "text-amber-400";
      case "ARBITEROS":
      case "ERR":
        return "text-red-400";
      default:
        return "text-slate-400";
    }
  };

  const exitBadgeStyle = (code: number) => {
    if (code === 0) return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    if (code === 403) return "bg-red-500/15 text-red-300 border-red-500/35";
    if (code === 404) return "bg-amber-500/15 text-amber-300 border-amber-500/35";
    return "bg-red-500/15 text-red-300 border-red-500/35";
  };

  return (
    <div className="space-y-5">
      {/* Primary Full-Width Live Server-Executed Sovereign CLI */}
      <section className="noc-surface rounded-md flex flex-col">
        <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
              Veklom Sovereign Operator CLI
            </h2>
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
              LIVE API EXEC · /api/cli/exec
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCatalog((v) => !v)}
              aria-expanded={showCatalog}
              className={`px-2.5 py-1 rounded text-[11px] font-mono border flex items-center gap-1.5 transition-colors ${
                showCatalog
                  ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-200"
                  : "bg-[#06080b] border-white/10 text-slate-300 hover:border-cyan-500/40"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Commands ({catalog.length || 22})
            </button>
            <button
              type="button"
              onClick={() => executeLiveCli("history")}
              className="px-2.5 py-1 rounded bg-[#06080b] border border-white/10 hover:border-cyan-500/40 text-[11px] font-mono text-slate-300 flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5" /> History
            </button>
            <button
              type="button"
              onClick={() => executeLiveCli("clear")}
              className="px-2.5 py-1 rounded bg-[#06080b] border border-white/10 hover:border-white/25 text-[11px] font-mono text-slate-400 hover:text-slate-100 flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </button>
          </div>
        </div>

        {/* Collapsible Live Command Reference Drawer (GET /api/cli/commands) */}
        {showCatalog && catalog.length > 0 && (
          <div className="px-4 py-3 border-b border-white/10 bg-[#070a0f] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-56 overflow-y-auto custom-scrollbar">
            {catalog.map((spec) => (
              <button
                key={spec.command}
                type="button"
                onClick={() => {
                  const prefill = spec.command === "api" ? "api get /api/health" : spec.command;
                  setCliInput(prefill);
                  setShowCatalog(false);
                  cliInputRef.current?.focus();
                }}
                className="text-left p-2 rounded bg-[#0b1017] border border-white/10 hover:border-cyan-500/45 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-semibold text-cyan-300">
                    {spec.command}
                  </span>
                  <span className="text-[9px] font-mono uppercase text-slate-500">
                    {spec.category}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                  {spec.usage}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 leading-snug">
                  {spec.description}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Quick-Run Live Command Strip */}
        <div className="px-3 py-2 border-b border-white/5 flex items-center gap-1.5 overflow-x-auto custom-scrollbar bg-[#090d13]">
          {QUICK_CLI_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={cliRunning}
              onClick={() => executeLiveCli(cmd)}
              className="px-2.5 py-1 rounded bg-[#06080b] border border-white/10 hover:border-cyan-500/50 text-[11px] font-mono text-slate-300 hover:text-cyan-300 whitespace-nowrap shrink-0 disabled:opacity-40"
            >
              {cmd}
            </button>
          ))}
        </div>

        {/* Live Transcript Buffer */}
        <div
          data-testid="operator-cli-output"
          className="p-4 h-[340px] overflow-y-auto custom-scrollbar font-mono text-xs space-y-3 bg-[#06080b]"
        >
          {cliBlocks.map((block) => {
            const hasData = block.data !== undefined;
            const isExpanded = Boolean(expandedJsonIds[block.id]);
            return (
              <div
                key={block.id}
                data-testid="cli-transcript-block"
                className="border-b border-white/5 pb-3 last:border-b-0 last:pb-0 space-y-1.5"
              >
                {/* Command Header Line + Exit/HTTP/Latency Badges */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-emerald-400 font-semibold shrink-0">veklom@uacp-v5:~$</span>
                    <span className="text-slate-100 font-semibold break-all">{block.command}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${exitBadgeStyle(
                        block.exitCode
                      )}`}
                    >
                      EXIT {block.exitCode}
                    </span>
                    {typeof block.httpStatus === "number" && (
                      <span className="px-1.5 py-0.5 rounded border border-sky-500/30 bg-sky-500/10 text-sky-300 text-[10px] font-mono">
                        HTTP {block.httpStatus}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-slate-500">{block.durationMs}ms</span>
                    {hasData && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleJsonInspector(block.id)}
                          aria-expanded={isExpanded}
                          className="px-1.5 py-0.5 rounded border border-white/15 hover:border-cyan-500/50 text-[10px] font-mono text-cyan-300 flex items-center gap-1"
                        >
                          <Braces className="w-3 h-3" />
                          {isExpanded ? "Hide JSON" : "JSON"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyJson(block.id, block.data)}
                          aria-label={`Copy JSON for ${block.command}`}
                          className="px-1.5 py-0.5 rounded border border-white/15 hover:border-emerald-500/50 text-[10px] font-mono text-slate-300 flex items-center gap-1"
                        >
                          {copiedId === block.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Copy
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Output Lines */}
                <div className="space-y-1 pl-1">
                  {block.lines.map((line, i) => (
                    <div key={i} className="flex items-start gap-2 leading-relaxed">
                      <span className={`font-semibold shrink-0 ${tagColor(line.tag)}`}>
                        [{line.tag}]
                      </span>
                      <span className="text-slate-200 whitespace-pre-wrap break-words">
                        {line.text}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Expandable Raw JSON Inspector */}
                {hasData && isExpanded && (
                  <pre
                    data-testid="cli-json-inspector"
                    className="mt-2 p-3 rounded bg-[#0a0f16] border border-cyan-500/25 text-[11px] font-mono text-cyan-200 overflow-x-auto max-h-64 custom-scrollbar"
                  >
                    {JSON.stringify(block.data, null, 2)}
                  </pre>
                )}
              </div>
            );
          })}
          <div ref={cliEndRef} />
        </div>

        {/* Tab Autocomplete Strip */}
        {autocompleteMatches.length > 0 && cliInput.trim().length > 0 && (
          <div className="px-3 py-1.5 border-t border-white/10 bg-[#080c12] flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
            <span className="text-[10px] font-mono text-slate-500 shrink-0">TAB:</span>
            {autocompleteMatches.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => {
                  setCliInput(suggestion);
                  cliInputRef.current?.focus();
                }}
                className="px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono text-cyan-300 hover:bg-cyan-500/20 whitespace-nowrap shrink-0"
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {/* Interactive Command Prompt */}
        <form onSubmit={handleCliSubmit} className="p-2.5 border-t border-white/10 flex items-center gap-2 bg-[#0a0e14]">
          <span className="hidden sm:inline text-xs font-mono font-semibold text-emerald-400 pl-1 shrink-0">
            veklom@uacp-v5:~$
          </span>
          <input
            ref={cliInputRef}
            type="text"
            aria-label="Operator terminal command"
            value={cliInput}
            onChange={(e) => setCliInput(e.target.value)}
            onKeyDown={handleCliKeyDown}
            placeholder="api get /api/health | veklom-tui | skies ready | vek-asd audit | pilot <intent> | mcp call get_system_status {}"
            className="flex-1 bg-[#06080b] border border-white/15 rounded px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={cliRunning || !cliInput.trim()}
            className="px-4 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-xs uppercase flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
          >
            {cliRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Exec
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" /> Run
              </>
            )}
          </button>
        </form>
      </section>

      {/* Secondary Row: Async Governed Job Runner + Live MCP Tool Runner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Async Governed Job Streamer (WebSocket streamExecution) */}
        <section className="xl:col-span-6 noc-surface rounded-md p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Play className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                  Async Governed Job Runner
                </h2>
              </div>
              <span className="text-[10px] font-mono text-emerald-400">WS Stream</span>
            </div>

            <p className="text-xs text-slate-400">
              Starts a background multi-stage workflow pushed live over WebSocket: ArbiterOS taint
              scan → SEKED compile → SAIQ route → MCP Zeno check → SHA-256 Decision Frame seal.
            </p>

            <form onSubmit={handleStartJob} className="flex gap-2">
              <input
                type="text"
                aria-label="Async governed job goal"
                value={jobGoal}
                onChange={(e) => setJobGoal(e.target.value)}
                placeholder="E.g., Audit telemetry compliance & seal state..."
                className="flex-1 bg-[#06080b] border border-white/15 rounded px-2.5 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={startingJob || !jobGoal.trim()}
                className="px-3 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-semibold text-xs uppercase whitespace-nowrap disabled:opacity-40"
              >
                {startingJob ? "Starting..." : "Launch"}
              </button>
            </form>
          </div>

          <div className="space-y-2.5 max-h-[245px] overflow-y-auto custom-scrollbar pr-1">
            {jobs.length === 0 ? (
              <div className="bg-[#06080b] border border-white/10 rounded p-4 text-center text-[11px] font-mono text-slate-500">
                No streamed jobs yet. Enter a workflow goal above or run{" "}
                <span className="text-cyan-400">job start &lt;goal&gt;</span> in the CLI.
              </div>
            ) : (
              jobs.map((job) => (
                <div
                  key={job.id}
                  data-testid="streamed-job-card"
                  className="bg-[#06080b] border border-white/10 rounded p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {job.goal}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase shrink-0 ${
                        job.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : job.status === "halted"
                          ? "bg-red-500/15 text-red-300"
                          : "bg-cyan-500/15 text-cyan-300"
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {job.stages.map((st, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-[11px] font-mono">
                        {st.status === "done" ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : st.status === "blocked" ? (
                          <XCircle className="w-3 h-3 text-red-400 shrink-0" />
                        ) : (
                          <Loader2 className="w-3 h-3 text-cyan-400 animate-spin shrink-0" />
                        )}
                        <span className="text-slate-300 shrink-0">{st.stage}:</span>
                        <span className="text-slate-400 truncate">{st.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Live MCP Tool Runner (quantum-uacp-server) */}
        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                Live MCP Tools Runner (quantum-uacp-server)
              </h2>
            </div>
            <span
              className={`text-[10px] font-mono font-semibold ${
                mcpConnected ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {mcpConnected ? `${mcpTools.length || 6} TOOLS READY` : "MCP OFFLINE"}
            </span>
          </div>

          <div className="space-y-2.5">
            <label className="block text-[10px] font-mono uppercase text-slate-400">
              SELECT MCP TOOL
              <select
                aria-label="Select live MCP tool"
                value={selectedTool}
                onChange={(e) => handleToolChange(e.target.value)}
                className="mt-1 w-full bg-[#06080b] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono text-slate-100"
              >
                {(mcpTools.length > 0
                  ? mcpTools
                  : Object.keys(DEFAULT_TOOL_ARGS).map((name) => ({ name, description: "" }))
                ).map((tool) => (
                  <option key={tool.name} value={tool.name}>
                    {tool.name}
                    {tool.description ? ` — ${tool.description.slice(0, 48)}` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[10px] font-mono uppercase text-slate-400">
              JSON ARGUMENTS
              <textarea
                rows={3}
                value={toolArgsJson}
                onChange={(e) => setToolArgsJson(e.target.value)}
                className="mt-1 w-full bg-[#06080b] border border-white/15 rounded p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </label>

            <button
              type="button"
              disabled={runningTool || !mcpConnected}
              onClick={handleRunMcpTool}
              className="w-full py-2 px-3 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-semibold text-xs uppercase disabled:opacity-40"
            >
              {runningTool ? "Invoking MCP Tool..." : `Run MCP Tool: ${selectedTool}`}
            </button>
          </div>

          {toolError && (
            <div className="bg-red-950/25 border border-red-500/35 rounded p-2.5 text-[11px] font-mono text-red-300">
              {toolError}
            </div>
          )}

          {toolOutput && (
            <pre
              data-testid="mcp-tool-output"
              className="bg-[#06080b] border border-cyan-500/25 rounded p-3 text-[11px] font-mono text-cyan-300 overflow-x-auto max-h-56 custom-scrollbar"
            >
              {toolOutput}
            </pre>
          )}
        </section>
      </div>

      {/* Bottom Row: Strategic Intent Console (Multi-Provider LLM) */}
      <section className="noc-surface rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
              Strategic Intent Console (Multi-Provider LLM)
            </h2>
          </div>
          <select
            aria-label="Select LLM Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="bg-[#06080b] border border-white/15 rounded px-2.5 py-1 text-[11px] font-mono text-cyan-300"
          >
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleOrchestrate} className="space-y-2.5">
          <textarea
            rows={2}
            aria-label="Strategic intent prompt"
            value={intentPrompt}
            onChange={(e) => setIntentPrompt(e.target.value)}
            placeholder="Dispatch an architectural synthesis intent through the RARA governance gate..."
            className="w-full bg-[#06080b] border border-white/15 rounded p-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 resize-none"
          />
          <button
            type="submit"
            disabled={orchestrating}
            className="w-full py-2 px-3 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-xs uppercase disabled:opacity-50"
          >
            {orchestrating ? "Orchestrating via Server..." : "Dispatch Cognitive Intent"}
          </button>
        </form>

        {orchestrationError && (
          <div
            role="alert"
            className="bg-red-950/25 border border-red-500/35 rounded p-2.5 text-[11px] font-mono text-red-300"
          >
            {orchestrationError}
          </div>
        )}

        {orchestrationResult && (
          <pre className="bg-[#06080b] border border-emerald-500/25 rounded p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-56 custom-scrollbar">
            {orchestrationResult}
          </pre>
        )}
      </section>
    </div>
  );
}
