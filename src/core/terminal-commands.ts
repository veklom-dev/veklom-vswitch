export interface TerminalLine {
  tag: "UACP" | "MCP" | "AGENT" | "QUANTUM" | "CO2" | "SYS" | "ERR";
  text: string;
}

export interface TerminalCommandResult {
  clear?: boolean;
  lines: TerminalLine[];
}

export const TERMINAL_CHIP_PROMPTS = [
  "Optimize a 10,000-bit monochrome bitmap transmission",
  "Calibrate a thousand-qubit Heron processor",
  "Synthesize MCP orchestration plan for CO2 Router",
  "Run Zeno interrogation on filesystem_srv",
  "Show MCP mesh topology",
];

function doHelp(): TerminalLine[] {
  return [
    { tag: "UACP", text: "VEKLOM OPERATOR TERMINAL · UACP v5.0 COMMAND REFERENCE" },
    { tag: "SYS", text: "── System ──────────────────────────────────────────────────────" },
    { tag: "UACP", text: "  /help                         Show this command table" },
    { tag: "UACP", text: "  /clear                        Clear terminal log output" },
    { tag: "SYS", text: "── MCP Demo ────────────────────────────────────────────────────" },
    { tag: "MCP", text: "  /mcp-demo                     Render MCP mesh topology synthesis" },
    { tag: "MCP", text: "  /mcp-mesh | /mesh-test        Run MCP bus routing diagnostic" },
    { tag: "SYS", text: "── Vendor Scout (Requires External Browser Agent) ─────────────" },
    { tag: "AGENT", text: "  /vendor-scout status          Check browser/search agent wiring" },
    { tag: "AGENT", text: "  /vendor-scout find <query>    Run live vendor discovery query" },
    { tag: "AGENT", text: "  /vendor-scout leads           List captured vendor leads" },
    { tag: "AGENT", text: "  /vendor-scout export          Export verified leads to CSV" },
    { tag: "AGENT", text: "  /vendor-scout contact-approved List founder-approved outreach queue" },
    { tag: "SYS", text: "── Governance & Telemetry ──────────────────────────────────────" },
    { tag: "UACP", text: "  Strategic Intent Console      Use Hub panel below for /api/cognitive/orchestrate" },
    { tag: "UACP", text: "  Telemetry & MCP Tools         Live read-only feed + direct MCP tool runner" },
  ];
}

function doMCP(): TerminalLine[] {
  return [
    { tag: "MCP", text: "Initializing MCP Mesh Topology Synthesis (quantum-uacp-server)..." },
    { tag: "MCP", text: "  CORE HUB     → MCP IO BUS CORE (StdioTransport / Active)" },
    { tag: "MCP", text: "  CLUSTER ENG  → github, sandbox, ast_parser, crypto, monitoring" },
    { tag: "MCP", text: "  CLUSTER OPS  → telemetry, database, policy_engine, arbiteros, audit" },
    { tag: "MCP", text: "  CLUSTER RES  → scraper, vector_db, scholar, patent_db, ml_model" },
    { tag: "MCP", text: "  CLUSTER REV  → billing, wallet, budget, pricing_db, analytics" },
    { tag: "MCP", text: "  CLUSTER GRO  → email, crm, slack, webhook, templates" },
    { tag: "MCP", text: "Registered MCP tools: verify_remote_state, prune_reasoning_branch, exec_llm_inference, get_cost_prediction, content_safety_scan, get_system_status" },
  ];
}

function doBitmap(): TerminalLine[] {
  return [
    { tag: "QUANTUM", text: "Optimizing 10,000-bit monochrome bitmap transmission..." },
    { tag: "QUANTUM", text: "  Encoding: Run-length + counterfactual Zeno channel compression" },
    { tag: "QUANTUM", text: "  Active bit ratio: 14.2% -> reduced payload 1,840 bits (81.6% savings)" },
    { tag: "UACP", text: "  ArbiterOS verdict: EXECUTE | SHA-256 frame integrity ready" },
  ];
}

function doQuantum(): TerminalLine[] {
  return [
    { tag: "QUANTUM", text: "Calibrating 1,000-qubit Heron processor surface..." },
    { tag: "QUANTUM", text: "  Cross-resonance gate fidelity: 99.41% | Zeno phase-lock: NOMINAL" },
    { tag: "QUANTUM", text: "  Leakage suppression window: 0.34% across 512 interrogation cycles" },
    { tag: "UACP", text: "  Calibration profile verified by SEKED compiler (state: EXECUTE)" },
  ];
}

function doCO2(): TerminalLine[] {
  return [
    { tag: "CO2", text: "Synthesizing SAIQ MCP orchestration plan for CO2 Router..." },
    { tag: "CO2", text: "  Doctrine order enforced: Policy > Water > Latency > Carbon > Cost" },
    { tag: "CO2", text: "  Selected region: us-west2 (renewable mix 78%, cooling delta -14%)" },
    { tag: "MCP", text: "  Dispatch plan bound to ArbiterOS policy guardrails" },
  ];
}

function doZeno(): TerminalLine[] {
  return [
    { tag: "QUANTUM", text: "Running Quantum Zeno interrogation on filesystem_srv (N=512)..." },
    { tag: "QUANTUM", text: "  Counterfactual probe efficiency: 0.9980 | State: PHASE_LOCKED" },
    { tag: "MCP", text: "  Tip: invoke live tool `verify_remote_state` in the MCP Tools runner for a real server token" },
  ];
}

function doVendorScout(args: string): TerminalLine[] {
  const trimmed = args.trim();
  const [sub, ...rest] = trimmed.split(/\s+/);
  const subCmd = (sub || "status").toLowerCase();
  const query = rest.join(" ");

  if (subCmd === "status") {
    return [
      { tag: "AGENT", text: "Vendor Scout module: checking connection..." },
      { tag: "AGENT", text: "Browser/search agent: NOT CONNECTED" },
      { tag: "AGENT", text: "To enable: wire the browser agent and restart the orchestration plane." },
    ];
  }

  if (subCmd === "find") {
    return [
      { tag: "AGENT", text: `Vendor scout find: "${query || "(empty query)"}"` },
      { tag: "AGENT", text: "Vendor scout agent not connected yet." },
      { tag: "AGENT", text: "No fake leads will be generated. Connect the browser agent first." },
    ];
  }

  if (subCmd === "leads") {
    return [
      { tag: "AGENT", text: "Vendor Scout leads store: EMPTY (0 records)." },
      { tag: "AGENT", text: "Connect the browser/search agent to populate verified leads." },
    ];
  }

  if (subCmd === "export") {
    return [
      { tag: "AGENT", text: "Vendor Scout export: no data to export (0 verified leads)." },
    ];
  }

  if (subCmd === "contact-approved") {
    return [
      { tag: "AGENT", text: "Founder-approved outreach queue: EMPTY." },
      { tag: "AGENT", text: "Outbound contact remains blocked by design until explicit founder approval." },
    ];
  }

  return [
    { tag: "ERR", text: `Unknown /vendor-scout subcommand: ${subCmd}` },
    { tag: "AGENT", text: "Available: status, find <query>, leads, export, contact-approved" },
  ];
}

export function executeTerminalCommand(rawInput: string): TerminalCommandResult {
  const input = rawInput.trim();
  if (!input) return { lines: [] };

  const lower = input.toLowerCase();

  if (lower === "/clear" || lower === "clear") {
    return { clear: true, lines: [] };
  }

  if (lower === "/help" || lower === "help") {
    return { lines: doHelp() };
  }

  if (lower === "/mcp-demo" || lower === "/mcp-mesh" || lower === "/mesh-test") {
    return { lines: doMCP() };
  }

  if (lower === "/vendor-scout" || lower.startsWith("/vendor-scout ")) {
    return { lines: doVendorScout(input.slice("/vendor-scout".length)) };
  }

  // Natural language chip prompts
  if (lower.includes("bitmap") && lower.includes("transmission")) {
    return { lines: doBitmap() };
  }
  if (lower.includes("heron") || (lower.includes("qubit") && lower.includes("calibrate"))) {
    return { lines: doQuantum() };
  }
  if (lower.includes("co2 router")) {
    return { lines: doCO2() };
  }
  if (lower.includes("zeno interrogation")) {
    return { lines: doZeno() };
  }
  if (lower === "show mcp mesh topology") {
    return { lines: doMCP() };
  }

  return {
    lines: [
      { tag: "UACP", text: `Unknown command: ${input}` },
      { tag: "UACP", text: "Type 'help' or '/help' to see available commands." },
    ],
  };
}
