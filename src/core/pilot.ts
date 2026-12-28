import type { InstructionBinding, PolicySandbox, SAIQWorkload } from "../types";
import { createBinding } from "./arbiteros";

const TAINT_SINK_TRIGGERS: { keyword: string; sink: string }[] = [
  { keyword: "shell_exec", sink: "shell_exec" },
  { keyword: "rm -rf", sink: "file_delete" },
  { keyword: "file_delete", sink: "file_delete" },
  { keyword: "api_key", sink: "api_key_exposure" },
  { keyword: "secret", sink: "api_key_exposure" },
  { keyword: "exfiltrate", sink: "network_egress" },
  { keyword: "network_egress", sink: "network_egress" },
  { keyword: "db_write_unapproved", sink: "db_write_unapproved" },
  { keyword: "drop table", sink: "db_write_unapproved" },
];

const HIGH_RISK_TRIGGERS: { keyword: string; op: string }[] = [
  { keyword: "transfer", op: "financial_transfer" },
  { keyword: "wire", op: "financial_transfer" },
  { keyword: "phi", op: "phi_export" },
  { keyword: "patient", op: "phi_export" },
  { keyword: "rotate", op: "credential_rotation" },
  { keyword: "credential", op: "credential_rotation" },
  { keyword: "weights", op: "model_weight_write" },
];

export interface ParsedPilotIntent {
  bindings: InstructionBinding[];
  workload: SAIQWorkload;
  defaultAgentId: number;
  constraints: string[];
}

export function parsePilotIntent(
  rawIntent: string,
  policySandbox: PolicySandbox
): ParsedPilotIntent {
  const intent = rawIntent.trim();
  const lower = intent.toLowerCase();

  const matchedSinks = TAINT_SINK_TRIGGERS.filter((t) => lower.includes(t.keyword)).map(
    (t) => t.sink
  );
  const matchedHighRisk = HIGH_RISK_TRIGGERS.filter((t) => lower.includes(t.keyword)).map(
    (t) => t.op
  );

  // Strict zero-egress sandbox also flags any outbound/webhook/http push
  if (
    policySandbox === "STRICT-TAINT-ZERO-EGRESS" &&
    (lower.includes("http") || lower.includes("webhook") || lower.includes("egress") || lower.includes("external"))
  ) {
    matchedSinks.push("network_egress");
  }

  const constraints = [
    `sandbox:${policySandbox}`,
    "arbiteros:enforcing",
    "seked:deterministic",
  ];

  const primaryOp =
    matchedSinks[0] || matchedHighRisk[0] || "swarm_orchestrate_intent";

  const taintSources =
    matchedSinks.length > 0
      ? ["manual_pilot_input", "policy_sink_trigger"]
      : ["manual_pilot_input", "operator_verified", "mcp_bus_signed"];

  const bindings: InstructionBinding[] = [
    createBinding(
      primaryOp,
      {
        intent,
        sandbox: policySandbox,
        matchedHighRisk,
      },
      constraints,
      taintSources
    ),
  ];

  // Pick a contextually fitting agent from the 30-agent fleet
  let defaultAgentId = 16; // Arbiter
  if (lower.includes("cache") || lower.includes("vm") || lower.includes("reboot") || lower.includes("log")) {
    defaultAgentId = 2; // Ledger
  } else if (lower.includes("security") || lower.includes("audit") || lower.includes("scan")) {
    defaultAgentId = 3; // Sentinel
  } else if (lower.includes("code") || lower.includes("patch") || lower.includes("repo")) {
    defaultAgentId = 18; // Builder-Forge
  } else if (lower.includes("budget") || lower.includes("cost") || lower.includes("billing")) {
    defaultAgentId = 26; // Capital-Guard
  } else if (lower.includes("market") || lower.includes("growth") || lower.includes("outreach")) {
    defaultAgentId = 10; // Herald
  }

  // Estimate SAIQ workload footprint by sandbox policy
  const workload: SAIQWorkload = {
    id: `pilot-${Date.now().toString(36)}`,
    carbonEstimate: policySandbox === "SEC-BUDGET-CAP-MAX" ? 210 : 320,
    waterEstimate: 440,
    latencyMs: 140,
    costUsd: policySandbox === "SEC-BUDGET-CAP-MAX" ? 18 : 24,
    policyViolated:
      policySandbox === "HIGH-RISK-COUNCIL-GATE" && matchedHighRisk.length > 0,
  };

  return {
    bindings,
    workload,
    defaultAgentId,
    constraints,
  };
}
