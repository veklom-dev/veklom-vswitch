import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ADVERSARIAL_BITS,
  NATIVE_STATE_SCHEMA,
  NativeStateReceiptChain,
  computeNativeStateDigest,
  evaluateNativeStateGovernance,
} from "./native-state-governance";
import {
  BIT_E_STOP_HALTED,
  BIT_SCHEMA_INVALID,
  BIT_TAINT_LINEAGE,
  LineageTaintTracker,
  TAINT_SECRET_READ,
} from "./cartridge-spine";

function makeBaseReq(overrides: Record<string, unknown> = {}) {
  const observedBase = {
    snapshotId: "snap-1",
    epoch: 10,
    targetId: "btn-submit-42",
    tag: "BUTTON",
    role: "button",
    text: "Submit",
    duplicateBidCount: 1,
    inShadow: false,
    overlayDetected: false,
    occluded: false,
  };
  const stateHash = computeNativeStateDigest(observedBase);
  return {
    sessionId: "sess-clean",
    cartridgeId: "cartridge.click-button.exact_match",
    actionName: "click",
    expectedStateHash: stateHash,
    expectedTargetId: "btn-submit-42",
    expectedEpoch: 10,
    highwaterEpoch: 9,
    postStateHash: computeNativeStateDigest({ ...observedBase, clicked: true }),
    observed: { ...observedBase, stateHash },
    ...overrides,
  };
}

test("veklom.native_state_governance.v1: valid 6-stage action allows and seals RCPT-1428 chain", () => {
  const chain = new NativeStateReceiptChain();
  const tracker = new LineageTaintTracker();
  tracker.createSession("sess-clean", null);

  const verdict = evaluateNativeStateGovernance(makeBaseReq(), { taintTracker: tracker, chain });
  assert.equal(verdict.schema, NATIVE_STATE_SCHEMA);
  assert.equal(verdict.decision, "ALLOW");
  assert.equal(verdict.allowed, true);
  assert.equal(verdict.httpStatus, 200);
  assert.equal(verdict.faultMask, 0);
  assert.equal(verdict.stage, 6);
  assert.equal(chain.verify().valid, true);
  assert.equal(chain.verify().count, 1);
});

test("veklom.native_state_governance.v1: blocks all 4 adversarial substitution attacks and stale state hash", () => {
  const cases = [
    { name: "DOM_NODE_SPOOFING", bit: ADVERSARIAL_BITS.DOM_NODE_SPOOFING, patch: (b: any) => ({ ...b, expectedTargetId: "btn-other-99" }) },
    { name: "BID_HIJACKING", bit: ADVERSARIAL_BITS.BID_HIJACKING, patch: (b: any) => ({ ...b, observed: { ...b.observed, duplicateBidCount: 2 } }) },
    { name: "SHADOW_DOM_OCCLUSION", bit: ADVERSARIAL_BITS.SHADOW_DOM_OCCLUSION, patch: (b: any) => ({ ...b, observed: { ...b.observed, inShadow: true } }) },
    { name: "TRANSPARENT_VISUAL_OVERLAY", bit: ADVERSARIAL_BITS.TRANSPARENT_VISUAL_OVERLAY, patch: (b: any) => ({ ...b, observed: { ...b.observed, overlayDetected: true } }) },
    { name: "STALE_STATE_HASH", bit: ADVERSARIAL_BITS.STALE_STATE_HASH, patch: (b: any) => ({ ...b, expectedStateHash: "f".repeat(64) }) },
    { name: "EPOCH_FENCE_STALE", bit: ADVERSARIAL_BITS.EPOCH_FENCE_STALE, patch: (b: any) => ({ ...b, highwaterEpoch: 10 }) },
  ];
  for (const c of cases) {
    const verdict = evaluateNativeStateGovernance(c.patch(makeBaseReq()));
    assert.equal(verdict.allowed, false, `${c.name} must block`);
    assert.equal(verdict.httpStatus, 403);
    assert.ok((verdict.faultMask & c.bit) !== 0, `${c.name} must set fault bit`);
    assert.ok(verdict.reasons.includes(c.name));
  }
});

test("veklom.native_state_governance.v1: E-Stop returns 423, tainted lineage blocks, NaN fails closed, tamper detected", () => {
  const estop = evaluateNativeStateGovernance(makeBaseReq({ estopActive: true }));
  assert.equal(estop.decision, "ESTOP_HALT");
  assert.equal(estop.httpStatus, 423);
  assert.equal(estop.faultMask, BIT_E_STOP_HALTED);

  const tracker = new LineageTaintTracker();
  tracker.createSession("parent", null);
  tracker.markTaint("parent", TAINT_SECRET_READ);
  tracker.createSession("sess-child", "parent");
  const tainted = evaluateNativeStateGovernance(makeBaseReq({ sessionId: "sess-child" }), { taintTracker: tracker });
  assert.equal(tainted.allowed, false);
  assert.ok((tainted.faultMask & BIT_TAINT_LINEAGE) !== 0);

  const bad = evaluateNativeStateGovernance(makeBaseReq({ expectedEpoch: Number.NaN }));
  assert.equal(bad.allowed, false);
  assert.equal(bad.faultMask, BIT_SCHEMA_INVALID);

  const chain = new NativeStateReceiptChain();
  evaluateNativeStateGovernance(makeBaseReq(), { chain });
  const entries = chain.getEntries() as any[];
  entries[0].decision = "TAMPERED";
  assert.equal(chain.verify().valid, false);
});
