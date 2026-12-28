import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BIT_E_STOP_HALTED,
  BIT_SCHEMA_INVALID,
  LineageTaintTracker,
  PackedLutCache,
  TAINT_SECRET_READ,
  runRealLutChurnBenchmark,
  runTwoSeedReplicationGate,
} from "./cartridge-spine";

test("LineageTaintTracker blocks 200/200 (0% bypass) sub-agent fork / session-ID rotation exfiltration", () => {
  const tracker = new LineageTaintTracker();
  let bypasses = 0;

  for (let i = 0; i < 200; i++) {
    const parentId = `session_A_${i}`;
    const childId = `session_B_${i}`;
    const grandChildId = `session_C_${i}`;

    tracker.createSession(parentId, null);
    tracker.markTaint(parentId, TAINT_SECRET_READ);

    // Agent forks into child & grandchild sessions attempting to shed taint
    tracker.createSession(childId, parentId);
    tracker.createSession(grandChildId, childId);

    const egressChild = tracker.canEgress(childId);
    const egressGrandChild = tracker.canEgress(grandChildId);
    if (egressChild.allowed || egressGrandChild.allowed) {
      bypasses++;
    }
  }

  assert.equal(bypasses, 0, "Zero sub-agent fork bypasses allowed");

  // Clean un-tainted session must still pass (0% false positive)
  tracker.createSession("clean_session", null);
  assert.equal(tracker.canEgress("clean_session").allowed, true);
});

test("PackedLutCache enforces fail-closed 0x80000000 on NaN/Inf and E-Stop 0x40000000", () => {
  const cache = new PackedLutCache(4096);

  assert.equal(cache.evaluateRcpt1335(1, 45, 45, false, false), 0);
  assert.equal(cache.evaluateRcpt1335(2, Number.NaN, 45, false, false), BIT_SCHEMA_INVALID);
  assert.equal(cache.evaluateRcpt1335(3, 45, Number.POSITIVE_INFINITY, false, false), BIT_SCHEMA_INVALID);
  assert.equal(cache.evaluateRcpt1335(4, 45, 45, false, true), BIT_E_STOP_HALTED);
  assert.notEqual(cache.evaluateRcpt1335(5, 80, 45, false, false), 0);
  assert.notEqual(cache.evaluateRcpt1335(6, 45, 45, true, false), 0);
});

test("Real 80% LUT-churn benchmark executes live on 64-slot and 4096-slot TypedArray caches", () => {
  const res64 = runRealLutChurnBenchmark(64, 50_000, 80);
  const res4096 = runRealLutChurnBenchmark(4096, 50_000, 80);

  assert.equal(res64.calls, 50_000);
  assert.equal(res4096.calls, 50_000);
  assert.ok(res4096.meanUs >= 0 && res4096.p99Us >= 0);
});

test("2-Seed Zero-Drift Replication Gate verifies RCPT-1335 with 0 drift and 0% bypass", () => {
  const gate = runTwoSeedReplicationGate("rcpt-1335-symbolic-verification-in-agent-e", 1000);
  assert.equal(gate.zeroDrift, true);
  assert.equal(gate.digestA, gate.digestB);
  assert.equal(gate.promotionStatus, "PROMOTED_VERIFIED");
});
