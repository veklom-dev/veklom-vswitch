// SAIQ Environmental Execution Router
// Doctrine order: Policy > Water > Latency > Carbon > Cost

import { SAIQDoctrine, SAIQWorkload } from "../types";

export function routeWorkload(workload: SAIQWorkload): SAIQDoctrine {
  const authorities: SAIQDoctrine["authorities"] = ["policy", "water", "latency", "carbon", "cost"];
  let routingDecision: SAIQDoctrine["routingDecision"] = "run";
  let reason = "All doctrine gates nominal — cleared for immediate execution";

  // Enforce strict priority hierarchy: Policy > Water > Latency > Carbon > Cost
  if (workload.policyViolated) {
    routingDecision = "deny";
    reason = "Policy authority violation — execution halted before dispatch";
  } else if (workload.waterEstimate > 1000) {
    routingDecision = "reroute";
    reason = `Water ceiling exceeded (${workload.waterEstimate}L > 1000L) — rerouting to cooler region`;
  } else if (workload.latencyMs > 5000) {
    routingDecision = "throttle";
    reason = `Latency SLA threshold exceeded (${workload.latencyMs}ms > 5000ms) — throttling queue`;
  } else if (workload.carbonEstimate > 500) {
    routingDecision = "delay";
    reason = `Carbon intensity elevated (${workload.carbonEstimate}g > 500g) — delaying to renewable window`;
  } else if (workload.costUsd > 100) {
    routingDecision = "deny";
    reason = `Budget cap exceeded ($${workload.costUsd} > $100) — execution denied by FinOps tie-breaker`;
  }

  return {
    authorities,
    workload: { ...workload },
    routingDecision,
    reason,
  };
}

export function getDoctrineOrder(): string[] {
  return [
    "1. Policy — HALT if internal security rules violated",
    "2. Water — Reroute if data center cooling strained",
    "3. Latency — Ensure SLA compliance",
    "4. Carbon — Delay non-urgent to renewable peak windows",
    "5. Cost — Final tie-breaker only",
  ];
}
