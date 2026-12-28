// ArbiterOS Kernel — Neuro-Symbolic Governor
// Encapsulates the probabilistic LLM core within a deterministic instruction-binding firewall

import { ArbiterOSVerdict, InstructionBinding, TaintReport, SEKEDInput } from "../types";
import { compile } from "./seked";

const BLOCKED_SINKS = ["network_egress", "db_write_unapproved", "api_key_exposure", "shell_exec", "file_delete"];
const HIGH_RISK_OPS = ["financial_transfer", "phi_export", "credential_rotation", "model_weight_write"];

export function validateInstruction(
  bindings: InstructionBinding[],
  contextHash: string,
): ArbiterOSVerdict {
  const taintReport = runTaintAnalysis(bindings);
  const policyRefs: string[] = [];

  if (taintReport.blocked) {
    return {
      allowed: false,
      state: "HALT",
      bindings,
      taintReport,
      policyRefs: ["ARBITER_POLICY_TAINT_BLOCK"],
    };
  }

  for (const binding of bindings) {
    if (HIGH_RISK_OPS.includes(binding.op)) {
      policyRefs.push(`ARBITER_HIGH_RISK_${binding.op.toUpperCase()}`);
    }
  }

  const sekedInput: SEKEDInput = {
    sigma: computeSigma(bindings),
    ci: computeConfidenceIndex(bindings),
    si: computeStrengthIndex(bindings),
    inputHash: contextHash,
  };

  const sekedOutput = compile(sekedInput);

  const allowed = sekedOutput.state !== "HALT";

  return {
    allowed,
    state: sekedOutput.state,
    bindings,
    taintReport,
    policyRefs,
  };
}

function runTaintAnalysis(bindings: InstructionBinding[]): TaintReport {
  const sources: string[] = [];
  const sinks: string[] = [];

  for (const binding of bindings) {
    sources.push(...binding.taintSources);
    if (BLOCKED_SINKS.some((sink) => binding.op.includes(sink) || JSON.stringify(binding.args).includes(sink))) {
      sinks.push(binding.op);
    }
  }

  const blocked = sinks.length > 0;
  return {
    sources: [...new Set(sources)],
    sinks: [...new Set(sinks)],
    blocked,
    reason: blocked ? `Blocked sinks detected: ${sinks.join(", ")}` : undefined,
  };
}

function computeSigma(bindings: InstructionBinding[]): number {
  const constraintCount = bindings.reduce((sum, b) => sum + b.constraints.length, 0);
  return Math.min(5, 1 + bindings.length * 0.5 + constraintCount * 0.2);
}

function computeConfidenceIndex(bindings: InstructionBinding[]): number {
  const hasValidArgs = bindings.every((b) => Object.keys(b.args).length > 0);
  return hasValidArgs ? 0.8 : 0.3;
}

function computeStrengthIndex(bindings: InstructionBinding[]): number {
  const taintSources = bindings.reduce((sum, b) => sum + b.taintSources.length, 0);
  return Math.min(1, taintSources * 0.15);
}

export function createBinding(
  op: string,
  args: Record<string, unknown>,
  constraints: string[] = [],
  taintSources: string[] = [],
): InstructionBinding {
  return { op, args, constraints, taintSources };
}
