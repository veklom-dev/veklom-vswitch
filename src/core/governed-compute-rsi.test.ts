import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ComputeWeightedTokenBucket,
  SingleUsePermitEngine,
  evaluateToolRsiPromotion,
} from "./governed-compute-rsi";

test("SingleUsePermitEngine enforces 0 -> 1 transition, blocks replay & in-flight revocation (HTTP 423), and chains PGL", () => {
  const engine = new SingleUsePermitEngine("test-secret");
  const p1 = engine.issuePermit("agent-001", "capi.veklom.com/v1/exec", "deploy_canary", 30_000);
  assert.equal(p1.state, 0);

  // First consumption succeeds (0 -> 1) and appends to PGL
  const first = engine.consumePermit(p1.permitId, p1.signature, "canary_v2");
  assert.equal(first.allowed, true);
  assert.equal(first.httpStatus, 200);
  assert.ok(first.ledgerEntry?.entryHash.length === 64);

  // Replay attempt is denied fail-closed (HTTP 423)
  const replay = engine.consumePermit(p1.permitId, p1.signature, "canary_v2");
  assert.equal(replay.allowed, false);
  assert.equal(replay.httpStatus, 423);

  // In-flight revocation blocks unused permit
  const p2 = engine.issuePermit("agent-001", "capi.veklom.com/v1/exec", "wire_transfer", 30_000);
  assert.equal(engine.revokeInFlight(p2.permitId), true);
  const revokedRes = engine.consumePermit(p2.permitId, p2.signature, "wire_100");
  assert.equal(revokedRes.allowed, false);
  assert.equal(revokedRes.httpStatus, 423);

  assert.equal(engine.getLedgerSnapshot().entries, 1);
});

test("ComputeWeightedTokenBucket enforces weighted token cost and emits HTTP 429 jittered backpressure", () => {
  const bucket = new ComputeWeightedTokenBucket(1000, 100);
  const ok = bucket.tryAcquire(200, 100, 50); // cost = 200 + 300 + 50 = 550 <= 1000
  assert.equal(ok.allowed, true);
  assert.equal(ok.httpStatus, 200);
  assert.equal(ok.cost, 550);

  const throttled = bucket.tryAcquire(500, 200, 50); // cost = 1150 > remaining ~450
  assert.equal(throttled.allowed, false);
  assert.equal(throttled.httpStatus, 429);
  assert.ok(throttled.retryAfterMs > 0);
});

test("evaluateToolRsiPromotion verifies 2-seed zero-drift before promoting tool to canary DAG", () => {
  const res = evaluateToolRsiPromotion("rcpt-1335-symbolic-verification-in-agent-e", "v1.1.0-rsi", 500);
  assert.equal(res.twoSeedZeroDrift, true);
  assert.equal(res.promotedToDag, true);
  assert.equal(res.requiresHumanRolloutApproval, true);
  assert.equal(res.status, "PROMOTED_CANARY_READY");
});
