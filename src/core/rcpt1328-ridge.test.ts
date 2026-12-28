import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateRcpt1328WithSeked,
  runRidgeRegularizationExperiment,
} from "./rcpt1328-ridge";
import { GovernorRuntime } from "./vchip/governor";

test("RCPT-1328 + SEKED guard blocks kappa>1e6, bias>0.02, n>50000, and NaN/null fail-closed", () => {
  const clean = evaluateRcpt1328WithSeked({ kappa_1e6: false, bias: 0.0001, n: 10000 });
  assert.equal(clean.allowed, true);
  assert.notEqual(clean.sekedState, "HALT");

  const g1 = evaluateRcpt1328WithSeked({ kappa_1e6: true, bias: 0.0001, n: 10000 });
  assert.equal(g1.allowed, false);
  assert.equal(g1.rule_id, "R-1328-G1");
  assert.equal(g1.sekedState, "HALT");

  const g2 = evaluateRcpt1328WithSeked({ kappa_1e6: false, bias: 0.05, n: 10000 });
  assert.equal(g2.allowed, false);
  assert.equal(g2.rule_id, "R-1328-G2");

  const g3 = evaluateRcpt1328WithSeked({ kappa_1e6: false, bias: 0.001, n: 60000 });
  assert.equal(g3.allowed, false);
  assert.equal(g3.rule_id, "R-1328-G3");

  const malformed = evaluateRcpt1328WithSeked(null);
  assert.equal(malformed.allowed, false);
  assert.equal(malformed.sekedState, "HALT");
});

test("Real clustered 3D ridge regularization experiment stabilizes kappa <= 1e6 with bias <= 0.02 (KEEP)", () => {
  const exp = runRidgeRegularizationExperiment(10000, 1e-7);
  assert.ok(exp.estimatedKappaBefore > 1e6, "Unregularized clustered Gaussian matrix must be ill-conditioned");
  assert.ok(exp.estimatedKappaAfter <= 1e6, "Ridge regularization must bring kappa <= 1e6");
  assert.ok(exp.measuredBias <= 0.02, "Bias must remain <= 0.02");
  assert.equal(exp.decision, "KEEP");
  assert.equal(exp.sekedVerdict.allowed, true);
});

test("GovernorRuntime.governWithStabilityGate allocates V-Chip CPU, vGPU Ridge, Lock Backoff, or HTTP 423 HALT", () => {
  const gov = new GovernorRuntime();

  // 1. Small clean payload -> V-Chip CPU Fast Lane
  const cpu = gov.governWithStabilityGate({ kappa_1e6: false, bias: 0.0001, n: 2048 }, 256 * 1024);
  assert.equal(cpu.allocation, "VCHIP_CPU_FAST_LANE");
  assert.equal(cpu.httpStatus, 200);

  // 2. Large dense payload -> vGPU Parallel Plane with Ridge
  const gpu = gov.governWithStabilityGate({ kappa_1e6: false, bias: 0.0001, n: 10000 }, 16 * 1024 * 1024);
  assert.equal(gpu.allocation, "VGPU_PARALLEL_RIDGE");
  assert.equal(gpu.httpStatus, 200);

  // 3. Contended Redis Lock Monitor signal (6% success, 17.09ms spike) -> BACKOFF_FORTIFY
  const contended = gov.governWithStabilityGate(
    { kappa_1e6: false, bias: 0.0001, n: 10000 },
    16 * 1024 * 1024,
    { lockSuccessRatePct: 6, avgLockLatencyMs: 1.4, maxLockLatencyMs: 17.09, activeLeasedLocks: 4, keyspaceCapacity: 8 }
  );
  assert.equal(contended.allocation, "BACKOFF_FORTIFY");
  assert.ok(contended.recommendedBackoffMs >= 150);

  // 4. Ill-conditioned matrix (kappa > 1e6) -> Fail-closed HTTP 423 HALT
  const halted = gov.governWithStabilityGate({ kappa_1e6: true, bias: 0.0001, n: 10000 }, 16 * 1024 * 1024);
  assert.equal(halted.allocation, "HALTED");
  assert.equal(halted.httpStatus, 423);
});
