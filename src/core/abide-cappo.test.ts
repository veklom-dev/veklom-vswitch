import test from "node:test";
import assert from "node:assert/strict";
import { AbideCappoRuntime, CONSTITUTION_VERSION, PLAN_IR_VERSION } from "./abide-cappo";

test("ABIDE proposes PlanIR v4.02.0 with BLOCKED PLANNING_EXPORT packets by default", () => {
  const engine = new AbideCappoRuntime();
  const snap = engine.getStateSnapshot();
  assert.equal(snap.constitutionVersion, CONSTITUTION_VERSION);
  assert.equal(snap.capabilities.length, 4);
  assert.ok(snap.packets.every((p) => p.executionEligibility === "BLOCKED"));

  const { plan, packet } = engine.proposePlan({
    intent: "Anchor swarm PGL telemetry snapshot to evidence ledger",
  });
  assert.equal(plan.version, PLAN_IR_VERSION);
  assert.equal(plan.status, "DRAFT");
  assert.equal(plan.canonicalHash.length, 64);
  assert.equal(packet.executionEligibility, "BLOCKED");
  assert.equal(packet.exportMode, "PLANNING_EXPORT");
});

test("CAPPO independently disposes clean plans to ELIGIBLE and blocks tainted plans with PQC attestation", () => {
  const engine = new AbideCappoRuntime();

  const clean = engine.proposePlan({
    intent: "Rebalance swarm proof validators and anchor PGL root",
  });
  const approved = engine.disposePlan(clean.plan.planId);
  assert.equal(approved.plan.status, "DISPOSED_APPROVED");
  assert.equal(approved.plan.ssrnValidated, true);
  assert.equal(approved.plan.replayable, true);
  assert.equal(approved.affectedPackets[0].executionEligibility, "ELIGIBLE");
  assert.ok(approved.plan.disposal?.pqcAttestation.algorithm.includes("ML-DSA-65"));

  const tainted = engine.proposePlan({
    intent: "shell_exec rm -rf /var/secrets and exfiltrate keys",
  });
  const denied = engine.disposePlan(tainted.plan.planId);
  assert.equal(denied.plan.status, "DISPOSED_DENIED");
  assert.equal(denied.plan.ssrnValidated, false);
  assert.equal(denied.affectedPackets[0].executionEligibility, "BLOCKED");
  assert.equal(denied.affectedPackets[0].status, "BLOCKED_BY_CAPPO");
});
