// Pure CLI Command Parser, Catalog & Safe Internal API Path Validator
// Decoupled from HTTP/Express so every parsing and validation rule is unit-tested.

export interface CliCommandSpec {
  command: string;
  usage: string;
  category: "System" | "API Lifecycle" | "Swarm & Governance" | "MCP & Jobs" | "VEKLOM Host";
  description: string;
}

export interface ParsedCliCommand {
  raw: string;
  cmd: string;
  args: string[];
  rest: string;
}

export const CLI_COMMAND_CATALOG: CliCommandSpec[] = [
  { command: "help", usage: "help", category: "System", description: "List all available live CLI commands" },
  { command: "clear", usage: "clear", category: "System", description: "Clear terminal output buffer (or Ctrl+L)" },
  { command: "history", usage: "history", category: "System", description: "Show server-side CLI command execution history" },
  { command: "status", usage: "status", category: "System", description: "Live UACP v5 health, MCP state, and host OS telemetry" },
  { command: "api", usage: "api get /api/health | api post /api/seked/compile {...}", category: "API Lifecycle", description: "Execute live internal API GET/POST requests with status & JSON inspector" },
  { command: "agents", usage: "agents [all|active|idle|blocked|ENG|OPS|RES|REV|GRO]", category: "Swarm & Governance", description: "Query live 30-agent autonomous workforce" },
  { command: "agent", usage: "agent <activate|cycle|block|unblock> <id>", category: "Swarm & Governance", description: "Mutate a live agent state or trigger 24h memory cycle" },
  { command: "pilot", usage: "pilot <execution intent>", category: "Swarm & Governance", description: "Dispatch intent through ArbiterOS -> SEKED -> SAIQ -> Frame seal" },
  { command: "seked", usage: "seked <sigma 0-5> <ci 0-1> <si 0-1>", category: "Swarm & Governance", description: "Compile deterministic 7-state SEKED directive" },
  { command: "arbiter", usage: "arbiter <op> [taint_source]", category: "Swarm & Governance", description: "Validate instruction binding against ArbiterOS taint firewall" },
  { command: "saiq", usage: "saiq <water> <latencyMs> <carbon> <cost> [violated]", category: "Swarm & Governance", description: "Evaluate workload via Policy > Water > Latency > Carbon > Cost" },
  { command: "frames", usage: "frames [list|verify <idPrefix>]", category: "Swarm & Governance", description: "Inspect or SHA-256 verify sealed Decision Frames" },
  { command: "council", usage: "council [status|vote <eng|res|ops|rev|gro> <YEA|ABSTAIN|NAY>|propose <text>]", category: "Swarm & Governance", description: "Query ConGov 65% quorum, cast delegate votes, or propose motions" },
  { command: "mcp", usage: "mcp [status|tools|call <toolName> [jsonArgs]]", category: "MCP & Jobs", description: "Inspect and invoke live tools on quantum-uacp-server" },
  { command: "jobs", usage: "jobs | job start <goal>", category: "MCP & Jobs", description: "Launch async WebSocket-streamed governed jobs or view history" },
  { command: "signals", usage: "signals [list|refresh]", category: "MCP & Jobs", description: "Read or refresh live keyless ArXiv, Hacker News & CoinGecko feeds" },
  { command: "veklom", usage: "veklom <services|host|supervisor|evidence|skills|skies benchmark|skies sync>", category: "VEKLOM Host", description: "Probe all 9 local VEKLOM services (800ms), disk SHA-256 proofs & skills" },
  { command: "veklom-tui", usage: "veklom-tui", category: "VEKLOM Host", description: "Render live structured Sovereign TUI dashboard snapshot in terminal" },
  { command: "skies", usage: "skies <ready|status|benchmark|sync>", category: "VEKLOM Host", description: "Direct Skies by Veklom (:5000) readiness, vGPU benchmark & cloud sync CLI" },
  { command: "vek-asd", usage: "vek-asd <status|services|evidence|supervisor|skills|audit>", category: "VEKLOM Host", description: "Sovereign Engine ASD audit, host proofs & mesh diagnostics" },
  { command: "activecore", usage: "activecore <status|config>", category: "VEKLOM Host", description: "Probe Veklom ActiveCore (:9500) live AI config endpoint" },
  { command: "pqc", usage: "pqc <status|handshake|sign <msg>|merkle>", category: "Swarm & Governance", description: "Real NIST FIPS 203 ML-KEM-768, FIPS 204 ML-DSA-65 + Ed25519 & VNPAnchor Merkle root" },
  { command: "runs", usage: "runs | run <start <goal>|pause <id>|resume <id>|kill <id>>", category: "MCP & Jobs", description: "Control autonomous runs with live pause/resume/kill & PQC attestation" },
  { command: "approvals", usage: "approvals [list|deny <id>|attest <id>]", category: "Swarm & Governance", description: "Inspect, deny, or out-of-band ML-DSA-65 attest AmbientIntervention escalations" },
  { command: "vchip", usage: "vchip <status|preset <mode>|route <bytes> [ai]|falsify|ring|sql <q>|rollback <ep>|proofs|estop|clear-estop>", category: "Swarm & Governance", description: "Control 16-tile V-Chip switchboard, 23B CR delta, SharedArrayBuffer AREF ring, VirtualDB SQL & disk proofs" },
  { command: "gpc", usage: "gpc <demo|compile <json>>", category: "MCP & Jobs", description: "Compile a GPC DAG pipeline via Kahn topological sort & parallel waves into safe Python" },
  { command: "abide", usage: "abide <status|registry|propose <intent>>", category: "Swarm & Governance", description: "Compile intent into deterministic PlanIR v4.02.0 + BLOCKED ExecutionPackets (Constitution v4.02.1)" },
  { command: "cappo", usage: "cappo dispose <planIdPrefix>", category: "Swarm & Governance", description: "Evaluate proposed PlanIR against ArbiterOS & Capability Registry and seal ML-DSA-65 disposal" },
  { command: "/vendor-scout", usage: "/vendor-scout <status|find <q>|leads|export|contact-approved>", category: "VEKLOM Host", description: "Check live veklom-browser-agent (:47821) reachability & status" },
];

export const CLI_AUTOCOMPLETE_SUGGESTIONS: string[] = [
  "help",
  "status",
  "history",
  "clear",
  "api get /api/health",
  "api get /api/agents",
  "api get /api/pqc/status",
  "api get /api/pqc/merkle",
  "api get /api/runs",
  "api get /api/approvals",
  "api get /api/mcp/status",
  "api get /api/council",
  "api get /api/veklom/services",
  "api get /api/veklom/host",
  "api get /api/veklom/evidence",
  "api get /api/signals",
  "api get /api/frames",
  "api get /api/pgl/spdx",
  "api post /api/seked/compile {\"sigma\":3.4,\"ci\":0.9,\"si\":0.8}",
  "pqc status",
  "pqc handshake",
  "pqc sign Sovereign control plane state root",
  "pqc merkle",
  "runs",
  "run start Rebalance swarm proof pipeline",
  "approvals",
  "agents active",
  "agents all",
  "agents ENG",
  "agent activate 2",
  "agent cycle 1",
  "pilot Flush secondary caches safely",
  "pilot shell_exec rm -rf /var/secrets",
  "seked 3.5 0.9 0.8",
  "arbiter shell_exec untrusted_prompt",
  "saiq 400 150 250 10",
  "frames list",
  "council status",
  "council vote rev YEA",
  "mcp status",
  "mcp tools",
  "mcp call get_system_status {}",
  "mcp call verify_remote_state {\"target_id\":\"core_bus\",\"zeno_cycles\":512}",
  "job start Audit swarm telemetry compliance",
  "jobs",
  "signals list",
  "signals refresh",
  "veklom services",
  "veklom host",
  "veklom evidence",
  "veklom supervisor",
  "veklom skills",
  "veklom-tui",
  "skies ready",
  "skies benchmark",
  "skies sync",
  "vek-asd status",
  "vek-asd audit",
  "api get /api/vchip/state",
  "api get /api/vchip/proofs",
  "vchip status",
  "vchip preset all-private",
  "vchip preset hybrid-smart",
  "vchip preset cloud-surge",
  "vchip route 32768 16",
  "vchip route 33554432 128",
  "vchip falsify",
  "vchip ring",
  "vchip sql SELECT * FROM shards WHERE precision = 'FP64'",
  "vchip proofs",
  "vchip estop",
  "vchip clear-estop",
  "gpc demo",
  "api get /api/abide/state",
  "abide status",
  "abide registry",
  "abide propose Anchor swarm PGL telemetry",
  "cappo dispose plan-ir-1fd96aab",
  "activecore status",
  "/vendor-scout status",
];

/**
 * Tokenizes a CLI command string, preserving quoted phrases while remaining
 * strictly deterministic and immune to shell metacharacter interpretation.
 */
export function parseCliInput(rawInput: string): ParsedCliCommand | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) tokens.push(current);
  if (tokens.length === 0) return null;

  const cmd = tokens[0].toLowerCase();
  const args = tokens.slice(1);
  const firstSpace = trimmed.search(/\s/);
  const rest = firstSpace >= 0 ? trimmed.slice(firstSpace).trim() : "";

  return { raw: trimmed, cmd, args, rest };
}

/**
 * Validates that an `api get` / `api post` path is strictly an internal `/api/*`
 * route with no SSRF vectors, path traversal, or recursive `/api/cli/exec` loops.
 */
export function validateInternalApiPath(rawPath: string): { ok: true; path: string } | { ok: false; error: string } {
  const cleaned = rawPath.trim();
  if (!cleaned) return { ok: false, error: "API path is required (e.g., /api/health)." };
  if (!cleaned.startsWith("/api/")) {
    return { ok: false, error: "Only internal /api/* paths are permitted in the CLI API runner." };
  }
  if (cleaned.length > 256) {
    return { ok: false, error: "API path exceeds 256-character limit." };
  }
  if (
    cleaned.includes("..") ||
    cleaned.includes("//") ||
    cleaned.includes("\\") ||
    cleaned.includes("@") ||
    /[\r\n\0\s]/.test(cleaned)
  ) {
    return { ok: false, error: "API path contains disallowed traversal or control characters." };
  }
  if (cleaned === "/api/cli/exec" || cleaned.startsWith("/api/cli/exec?")) {
    return { ok: false, error: "Recursive invocation of /api/cli/exec is blocked." };
  }
  if (!/^\/api\/[a-zA-Z0-9._/?=&:%-]+$/.test(cleaned)) {
    return { ok: false, error: "API path contains invalid characters." };
  }
  return { ok: true, path: cleaned };
}

export function findCliAutocomplete(prefix: string): string[] {
  const q = prefix.trim().toLowerCase();
  if (!q) return [];
  return CLI_AUTOCOMPLETE_SUGGESTIONS.filter((s) => s.toLowerCase().startsWith(q)).slice(0, 6);
}
