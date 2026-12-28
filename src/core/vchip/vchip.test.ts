import test from "node:test";
import assert from "node:assert/strict";
import { ArefRingBridge, RingBackendTarget, RingLane, AREF_SLOT_BYTES } from "./arefRingBridge";
import {
  RaftSlabSwitchboard,
  evaluateActionLock,
  packControlRegisters23B,
  unpackControlRegisters23B,
} from "./busStateMachine";
import { GovernorRuntime, solveWeaveOptimalSms } from "./governor";
import {
  DEFAULT_SILICON_PARAMS,
  encodeUE5M3Scale,
  evaluateSollyaExp2,
  runFalsificationSuite,
} from "./siliconEngine";
import { VirtualDbRuntime } from "./virtualDb";
import { scanVerifiedProofVault } from "./proofVault";

test("ArefRingBridge SharedArrayBuffer put/get/consumed flips parity and enforces backpressure", () => {
  const ring = new ArefRingBridge(4);
  assert.equal(ring.getBuffer().byteLength, 4 * AREF_SLOT_BYTES);

  for (let i = 0; i < 4; i++) {
    assert.equal(
      ring.tryPut(RingLane.Fast, RingBackendTarget.CpuSimd, i, BigInt(i * 4096), 32768, BigInt(100 + i)),
      true
    );
  }
  // 5th put hits backpressure
  assert.equal(
    ring.tryPut(RingLane.Attested, RingBackendTarget.SrIovVulkan, 0, 0n, 65536, 999n),
    false
  );

  const item = ring.tryGet();
  assert.ok(item);
  assert.equal(item.slotIndex, 0);
  assert.equal(item.lane, RingLane.Fast);
  assert.equal(item.parity, 0);
  assert.equal(ring.consumed(item.slotIndex), true);

  // Refilling slot 0 now shows parity flipped to 1
  assert.equal(
    ring.tryPut(RingLane.Attested, RingBackendTarget.SrIovVulkan, 5, 4096n, 65536, 555n),
    true
  );
  const snap = ring.getSnapshot();
  assert.equal(snap.slots[0].iterationParity, 1);
  assert.equal(snap.totalPuts, 5);
  assert.equal(snap.totalConsumed, 1);
});

test("packControlRegisters23B / unpackControlRegisters23B preserves exact 23-byte wire delta and 5-predicate E-Stop", () => {
  const sw = new RaftSlabSwitchboard();
  const snap = sw.applyPreset("all-private");
  const packed = packControlRegisters23B(snap.registers);
  assert.equal(packed.byteLength, 23);

  const unpacked = unpackControlRegisters23B(packed);
  assert.equal(unpacked.CR0, "0x01");
  assert.equal(unpacked.CR1, "0xF001");
  assert.equal(unpacked.CR4, snap.registers.CR4);

  const denied = evaluateActionLock({
    policyAllows: true,
    leaseValid: true,
    fenceAccepted: false,
    verificationPasses: true,
    requiredApprovalPresent: true,
  });
  assert.equal(denied.permitted, false);
  assert.equal(denied.state, "fenced-estop");
  assert.equal(denied.bytesMutated, 0);
  assert.deepEqual(denied.failedPredicates, ["fenceAccepted"]);

  sw.triggerEstop("test-estop");
  assert.throws(() => sw.applyPreset("cloud-surge"), /fenced-estop/);
  const cleared = sw.clearEstop();
  assert.equal(cleared.estopEngaged, false);
});

test("GovernorRuntime routes small cache-pinned workloads to CPU fast lane and large dense workloads to SR-IOV GPU", () => {
  const vdb = new VirtualDbRuntime();
  const gov = new GovernorRuntime();
  const lease = vdb.getActiveLeases()[0];

  const smallDecision = gov.routeKernel({
    requestId: "req-small",
    kernelId: "aes-gcm",
    workloadClass: "NETWORK_PACKET_AES",
    trustedOrigin: true,
    mutatesState: false,
    requiresExactFp64: false,
    payloadBytes: 32 * 1024,
    arithmeticIntensity: 16,
    precision: "FP32",
    lease,
    deadlineUs: 500,
  });
  assert.equal(smallDecision.lane, "FAST_DETERMINISTIC");
  assert.equal(smallDecision.target, "CPU_SIMD_AVX512");
  assert.ok(smallDecision.estimatedLatencyUs < 100);

  const denseDecision = gov.routeKernel({
    requestId: "req-dense",
    kernelId: "fa4-prefill",
    workloadClass: "ATTENTION_PREFILL_FA4",
    trustedOrigin: false,
    mutatesState: true,
    requiresExactFp64: false,
    payloadBytes: 32 * 1024 * 1024,
    arithmeticIntensity: 128,
    precision: "FP4_UE5M3",
    lease,
    deadlineUs: 15000,
  });
  assert.equal(denseDecision.lane, "ATTESTED_SPECULATIVE");
  assert.equal(denseDecision.target, "GPU_SRIOV_VULKAN");

  const weave = solveWeaveOptimalSms(1200, 4800, 132, 48);
  assert.equal(weave.optimalCommSms + weave.computeSms, 132);
  assert.ok(weave.activeSmUtilizationPct > 85);
});

test("Sollya 2^x, UE5M3 microscaling, and 6-invariant Falsification Suite detect L3 CAT overlap", () => {
  const sollya = evaluateSollyaExp2(2.33, 3);
  assert.ok(sollya.relativeError < 1e-3);

  const ue = encodeUE5M3Scale(12800);
  assert.equal(ue.overflowPrevented, true);
  assert.ok(ue.headroomVsE4m3 > 130);

  const vdb = new VirtualDbRuntime();
  const okReport = runFalsificationSuite(DEFAULT_SILICON_PARAMS, vdb.getActiveLeases(), true);
  assert.equal(okReport.passed, true);
  assert.equal(okReport.checks.length, 6);

  // Inject colliding CAT way mask to prove invariant 6 fails closed
  const collidingLeases = [
    vdb.getActiveLeases()[0],
    { ...vdb.getActiveLeases()[1], catWayMask: vdb.getActiveLeases()[0].catWayMask },
  ];
  const badReport = runFalsificationSuite(DEFAULT_SILICON_PARAMS, collidingLeases, true);
  assert.equal(badReport.passed, false);
  const catCheck = badReport.checks.find((c) => c.id === "INV_L3_CAT_ISOLATION");
  assert.equal(catCheck?.passed, false);
});

test("VirtualDbRuntime performs non-destructive overlay commits, safe SQL queries, and zero-copy rollback", () => {
  const vdb = new VirtualDbRuntime();
  const baseEpoch = vdb.getStateSnapshot().currentEpoch;
  const origDigest = vdb.getImmutableBaseShard("tensor.vdb.delta_index")?.valueDigest;

  const receipt = vdb.commitOverlayDelta({
    requestId: "req-ov-1",
    shardKey: "tensor.vdb.delta_index",
    tenantId: "vdb-sql-core",
    cacheColorId: 2,
    payloadBytes: 524288,
    precision: "FP64",
    lane: "ATTESTED_SPECULATIVE",
    falsificationPassed: true,
  });
  assert.equal(receipt.committedEpoch, baseEpoch + 1);
  // Immutable source store must remain untouched
  assert.equal(vdb.getImmutableBaseShard("tensor.vdb.delta_index")?.valueDigest, origDigest);

  const sqlRes = vdb.executeSqlQuery("SELECT * FROM shards WHERE precision = 'FP64' ORDER BY payload_bytes DESC");
  assert.ok(sqlRes.rows.length >= 2);
  assert.throws(() => vdb.executeSqlQuery("DROP TABLE shards"), /SELECT/);

  const rb = vdb.rollbackToEpoch(baseEpoch);
  assert.equal(rb.rolledBackTo, baseEpoch);
  assert.equal(rb.newEpoch, baseEpoch + 2);
});

test("ProofVault indexes real disk proof artifacts with SHA-256 digests", () => {
  const vault = scanVerifiedProofVault();
  assert.ok(vault.totalArtifacts >= 10, `Expected >=10 proof artifacts, got ${vault.totalArtifacts}`);
  assert.equal(vault.merkleChainHash.length, 64);
  assert.ok(vault.artifacts.every((a) => a.sha256.length === 64));
});
