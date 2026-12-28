// UACP v5 Unified Type System — Sovereign AI Governance Kernel + Swarm NOC

export type SEKEDState = "EXECUTE" | "EXPAND" | "HALT" | "SCALE_BACK" | "GRIND" | "CLARIFY" | "FORTIFY";

export type SwarmCluster = "ENG" | "OPS" | "RES" | "REV" | "GRO";

export type PolicySandbox =
  | "STANDARD-GOVERNANCE"
  | "STRICT-TAINT-ZERO-EGRESS"
  | "SEC-BUDGET-CAP-MAX"
  | "HIGH-RISK-COUNCIL-GATE";

export interface SEKEDInput {
  sigma: number;
  ci: number; // Confidence Index
  si: number; // Strength Index
  inputHash: string;
}

export interface SEKEDOutput {
  state: SEKEDState;
  directive: string;
  confidence: number;
  timestamp: string;
  signature: string;
}

export interface InstructionBinding {
  op: string;
  args: Record<string, unknown>;
  constraints: string[];
  taintSources: string[];
}

export interface TaintReport {
  sources: string[];
  sinks: string[];
  blocked: boolean;
  reason?: string;
}

export interface ArbiterOSVerdict {
  allowed: boolean;
  state: SEKEDState;
  bindings: InstructionBinding[];
  taintReport: TaintReport;
  policyRefs: string[];
}

export type AgentDivision =
  | "Product Operations"
  | "Core Operations"
  | "Security Engineering"
  | "Internal Governance"
  | "Outreach & Comms"
  | "Knowledge Extraction"
  | "Cryptographic Ops"
  | "Predictive Governance"
  | "Code Engineering"
  | "Competitive Intel"
  | "Industry Research"
  | "External Comms"
  | "Experimental Ops"
  | "Builder Ops"
  | "Financial FinOps"
  | "Compliance & Risk"
  | "Product Analytics"
  | "Executive Governance";

export interface AgentDefinition {
  id: number;
  designation: string;
  division: AgentDivision;
  responsibility: string;
  mcpServers: string[];
  acpPeers: number[];
  status: "idle" | "active" | "blocked" | "consolidating";
  messageCount: number;
  lastReset: string;
}

export interface MemoryCycle {
  agentId: number;
  phase: "compression" | "eviction" | "loading";
  summary: string;
  vectorEmbedding: number[];
  storedAt: string;
  messageCount: number;
}

export interface DecisionFrame {
  frameId: string;
  agentId: number;
  prompt: string;
  contextWindow: string;
  sekedScores: SEKEDOutput;
  action: string;
  sha256Hash: string;
  timestamp: string;
  nonRepudiationProof: string;
}

export interface SAIQWorkload {
  id: string;
  carbonEstimate: number;
  waterEstimate: number;
  latencyMs: number;
  costUsd: number;
  policyViolated?: boolean;
}

export interface SAIQDoctrine {
  authorities: ("policy" | "water" | "latency" | "carbon" | "cost")[];
  workload: SAIQWorkload;
  routingDecision: "run" | "reroute" | "delay" | "throttle" | "deny";
  reason?: string;
}

export interface PilotInjectionResult {
  id: string;
  intent: string;
  policySandbox: PolicySandbox;
  agentId: number;
  agentDesignation: string;
  verdict: ArbiterOSVerdict;
  sekedOutput: SEKEDOutput;
  saiqDecision: SAIQDoctrine;
  frame: DecisionFrame | null;
  timestamp: string;
}

export interface SysconEntry {
  id: string;
  timestamp: string;
  source: "ARBITEROS" | "SEKED" | "MCP-IO" | "MEMORY" | "FRAME" | "SAIQ" | "PILOT" | "COUNCIL" | "SYS";
  message: string;
  level: "info" | "success" | "warn" | "error";
}

export interface MCPStatusResponse {
  local_mcp: {
    connected: boolean;
    reconnecting: boolean;
    reconnectAttempts: number;
    lastConnected: string | null;
    uptime: number;
    toolCount?: number;
  };
  cappo: unknown;
}

export interface MCPToolDescriptor {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface QuantumTelemetry {
  zeno_cycles: number;
  leakage_rate: number;
  fidelity: number;
  vibration_1x?: number;
  vibration_2x?: number;
  carpet_noise?: number;
  timestamp: string;
  status?: string;
}

export interface WorkspaceState {
  agents: AgentDefinition[];
  activeFrames: DecisionFrame[];
  memoryCycles: MemoryCycle[];
  sekedEngine: SEKEDOutput | null;
  arbiterOS: ArbiterOSVerdict | null;
  saiqStatus: SAIQDoctrine | null;
}

export interface UACPEvent {
  type:
    | "agent_update"
    | "frame_sealed"
    | "memory_cycle"
    | "seked_directive"
    | "arbiter_verdict"
    | "saiq_routing"
    | "pilot_injection"
    | "syscon_log"
    | "mcp_tool_call"
    | "job_update"
    | "signals_updated";
  payload: unknown;
  timestamp: string;
}
