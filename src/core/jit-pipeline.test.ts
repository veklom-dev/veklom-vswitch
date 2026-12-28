import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JitSkillLeaseManager,
  buildSkillMerkleDag,
  executeJitWorkflowPipeline,
} from "./jit-pipeline";

test("JitSkillLeaseManager blocks cross-skill hijack, exhausted uses, and post-revocation replay (HTTP 423)", () => {
  const mgr = new JitSkillLeaseManager();
  const lease = mgr.mountForStep("run-1", "step-x", "skill-x", "hash-x", 30_000, 1);

  // Hijack attempt: agent tries to call skill-y while holding skill-x lease -> HTTP 423
  const hijack = mgr.useLease(lease.leaseId, "skill-y");
  assert.equal(hijack.allowed, false);
  assert.equal(hijack.httpStatus, 423);

  // Legitimate single use of skill-x succeeds
  const ok = mgr.useLease(lease.leaseId, "skill-x");
  assert.equal(ok.allowed, true);
  assert.equal(ok.httpStatus, 200);

  // Replay attempt after maxUses=1 exhausted -> HTTP 423
  const exhausted = mgr.useLease(lease.leaseId, "skill-x");
  assert.equal(exhausted.allowed, false);
  assert.equal(exhausted.httpStatus, 423);

  // Revoke and verify 0 active leases remain
  mgr.revokeLease(lease.leaseId);
  assert.equal(mgr.getActiveLeaseCount("run-1"), 0);
});

test("executeJitWorkflowPipeline runs X -> Y -> Z with step-scoped leases and zero lingering capabilities", () => {
  const mgr = new JitSkillLeaseManager();
  const receipt = executeJitWorkflowPipeline(
    [
      { stepId: "step-x", skillId: "veklom-browser-turnstile", action: "scan_market_news" },
      { stepId: "step-y", skillId: "rcpt-1328-ridge-regularization-lambda-is-t", action: "open_pull_request" },
      { stepId: "step-z", skillId: "veklom-browser-turnstile", action: "delete_database" },
    ],
    60_000,
    mgr
  );

  assert.equal(receipt.allStepsSealed, true);
  assert.equal(receipt.steps.length, 3);
  assert.equal(receipt.steps[0].status, "EXECUTED_AND_REVOKED");
  assert.equal(receipt.steps[1].status, "STAGED_AND_REVOKED");
  assert.equal(receipt.steps[2].status, "BLOCKED_AND_REVOKED");
  assert.equal(receipt.activeLeasesRemaining, 0, "Zero capabilities may linger after pipeline completes");
  assert.ok(receipt.receiptRootHash.length === 64);

  // Verify Merkle-DAG builds cleanly
  const dag = buildSkillMerkleDag();
  assert.ok(dag.rootHash.length === 64);
});
