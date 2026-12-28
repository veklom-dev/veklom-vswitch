// SEKED Compiler — Mathematical Determinism Engine
// Enforces unbreakable determinism: identical inputs → identical directives across 100,000 states

import { SEKEDInput, SEKEDOutput, SEKEDState } from "../types";
import crypto from "crypto";

const STATE_THRESHOLDS = {
  COLLAPSE_SIGMA: 1,
  SURGE_SIGMA: 4,
  GRIND_SIGMA_LOW: 1,
  GRIND_SIGMA_HIGH: 2,
  GRIND_CI_MIN: 0.5,
  GRIND_SI_MIN: 0.5,
  OVEREXTENSION_SI: 1,
  LOW_CONFIDENCE_CI: 0.4,
  LOW_STATUS_SI: 0.3,
};

export function compile(input: SEKEDInput): SEKEDOutput {
  const { sigma, ci, si, inputHash } = input;

  let state: SEKEDState;
  let directive: string;

  if (sigma < STATE_THRESHOLDS.COLLAPSE_SIGMA) {
    state = "HALT";
    directive = "Circuit breaker activated — task killed to prevent architectural failure";
  } else if (sigma >= STATE_THRESHOLDS.SURGE_SIGMA && si >= STATE_THRESHOLDS.OVEREXTENSION_SI) {
    state = "EXPAND";
    directive = "Scale resources horizontally — high-confidence, high-strength workload";
  } else if (sigma >= STATE_THRESHOLDS.SURGE_SIGMA && si < STATE_THRESHOLDS.OVEREXTENSION_SI) {
    state = "SCALE_BACK";
    directive = "Reduce resource allocation — prevent financial budget overrun";
  } else if (
    sigma >= STATE_THRESHOLDS.GRIND_SIGMA_LOW &&
    sigma <= STATE_THRESHOLDS.GRIND_SIGMA_HIGH &&
    ci >= STATE_THRESHOLDS.GRIND_CI_MIN &&
    si >= STATE_THRESHOLDS.GRIND_SI_MIN
  ) {
    state = "GRIND";
    directive = "Iterate and refine logic loop — target higher confidence state";
  } else if (sigma >= STATE_THRESHOLDS.COLLAPSE_SIGMA && ci < STATE_THRESHOLDS.LOW_CONFIDENCE_CI) {
    state = "CLARIFY";
    directive = "Pause execution — request human-in-the-loop input or RAG context pull";
  } else if (sigma >= STATE_THRESHOLDS.COLLAPSE_SIGMA && si < STATE_THRESHOLDS.LOW_STATUS_SI) {
    state = "FORTIFY";
    directive = "Reinforce execution path — invoke secondary validation agents";
  } else {
    state = "EXECUTE";
    directive = "Intent validated — pass to production environment for execution";
  }

  const confidence = Math.min(1, Math.max(0, (sigma / 5) * 0.5 + ci * 0.3 + si * 0.2));
  const timestamp = new Date().toISOString();
  const signature = crypto
    .createHash("sha256")
    .update(`${state}:${directive}:${inputHash}:${timestamp}`)
    .digest("hex")
    .substring(0, 16);

  return { state, directive, confidence, timestamp, signature };
}

export function verifyDeterminism(input: SEKEDInput, runs: number = 1000): boolean {
  const first = compile(input);
  for (let i = 0; i < runs; i++) {
    const result = compile({ ...input });
    if (result.state !== first.state || result.directive !== first.directive) {
      return false;
    }
  }
  return true;
}

export function getStateColor(state: SEKEDState): string {
  const colors: Record<SEKEDState, string> = {
    EXECUTE: "#22c55e",
    EXPAND: "#3b82f6",
    HALT: "#ef4444",
    SCALE_BACK: "#f59e0b",
    GRIND: "#a855f7",
    CLARIFY: "#f97316",
    FORTIFY: "#06b6d4",
  };
  return colors[state];
}
