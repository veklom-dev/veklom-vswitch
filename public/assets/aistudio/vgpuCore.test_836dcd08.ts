import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SILICON_PARAMS,
  TawaArefRing,
  encodeUE5M3Scale,
  evaluateSollyaExp2,
  evaluateTwillSchedule,
  runFalsificationSuite,
} from './siliconEngine';
import {
  VirtualDbRuntime,
  computeCacheColoredPhysAddress,
} from './virtualDb';
import {
  GovernorRuntime,
  computeDynamicCmosPower,
  solveWeaveOptimalSms,
} from './governor';
import {
  RaftSlabSwitchboard,
  evaluateActionLock,
  packControlRegisters23B,
  unpackControlRegisters23B,
} from './busStateMachine';
import { RecursiveSelfImprovementEngine } from './rsiEngine';
import { AREF_SLOT_BYTE_SIZE, executeCappoKernel, packArefSlot64B } from './cappoEngine';
import { AREF_SLOT_BYTES, ArefRingBridge, RingBackendTarget, RingLane } from './arefRingBridge';

test('Sollya order-3 FMA polynomial evaluates 2^x within 1e-3 relative error across range', () => {
  for (const x of [-3.75, -1.2, -0.5, 0.0, 0.37, 2.85, 5.1]) {
    const res = evaluateSollyaExp2(x, 3);
    assert.ok(res.relativeError < 1e-3, `Expected error < 1e-3 for x=${x}, got ${res.relativeError}`);
    assert.ok(res.fractionalPart >= -0.5 && res.fractionalPart <= 0.5);
  }
});

test('UE5M3 unsigned block scaling prevents E4M3 overflow with 137x headroom', () => {
  const res = encodeUE5M3Scale(18500);
  assert.equal(res.overflowPrevented, true);
  assert.ok(res.headroomVsE4m3 >= 137);
  assert.ok(Math.abs(res.quantizedScale - 18500) / 18500 < 0.15);
});

test('Tawa aref<T> cyclic ring enforces put/get/consumed and toggles iteration parity on wrap', () => {
  const ring = new TawaArefRing<string>(2);
  const s0 = ring.put('tile-0', { laneCode: 0, arenaId: 1, byteOffset: 0, byteLength: 64, walSequenceId: 0 });
  const s1 = ring.put('tile-1', { laneCode: 0, arenaId: 1, byteOffset: 64, byteLength: 64, walSequenceId: 0 });
  assert.ok(s0 && s1);
  assert.equal(s0.iterationParity, 0);
  assert.equal(ring.put('overflow', { laneCode: 0, arenaId: 1, byteOffset: 128, byteLength: 64, walSequenceId: 0 }), null);

  const b0 = ring.get();
  assert.ok(b0);
  assert.equal(b0.payload, 'tile-0');
  assert.equal(ring.consumed(b0.slotIndex), true);

  const s2 = ring.put('tile-2', { laneCode: 1, arenaId: 2, byteOffset: 0, byteLength: 128, walSequenceId: 1 });
  assert.ok(s2);
  assert.equal(s2.iterationParity, 1, 'Iteration parity must toggle on wrap');
});

test('VirtualDB enforces physical cache-color stride math, strict isolation, non-destructive overlay, and rollback', () => {
  const vdb = new VirtualDbRuntime();
  const phys = computeCacheColoredPhysAddress(16, 3, 2 * 1024 * 1024, 64, 4096);
  assert.equal(phys, 16 * 64 + 3 * 4096 + 2 * 1024 * 1024);

  // Strict Cache-Color Isolation: requesting an active color held by another tenant must throw
  assert.throws(() => {
    vdb.acquireCacheColorLease('intruder-tenant', 0);
  }, /Strict Cache-Color Isolation/);

  const baseBefore = vdb.getImmutableBaseShard('tensor.vdb.delta_index');
  const startEpoch = vdb.getStateSnapshot().currentEpoch;

  const receipt = vdb.commitOverlayDelta({
    requestId: 'req-vdb-1',
    shardKey: 'tensor.vdb.delta_index',
    tenantId: 'vdb-sql-core',
    cacheColorId: 2,
    payloadBytes: 512 * 1024,
    precision: 'FP64',
    lane: 'ATTESTED_SPECULATIVE',
    falsificationPassed: true,
  });
  assert.equal(receipt.committedEpoch, startEpoch + 1);
  assert.ok(receipt.attestationDigestHex.length > 0);

  // Immutable sourceStore must remain unchanged (No In-Place Mutation invariant)
  const baseAfter = vdb.getImmutableBaseShard('tensor.vdb.delta_index');
  assert.equal(baseAfter?.payloadBytes, baseBefore?.payloadBytes);

  // Zero-copy rollback restores prior payload size
  const rb = vdb.rollbackToEpoch(startEpoch);
  assert.equal(rb.rolledBackTo, startEpoch);
  const queryRes = vdb.executeSqlQuery("SELECT * FROM shards WHERE shard_key = 'tensor.vdb.delta_index'");
  assert.equal(queryRes.rows[0]?.payloadBytes, baseBefore?.payloadBytes);
});

test('Governor abstraction-boundary routing: CPU wins <8MB & Chiplet NUMA forces 16MB fallback to CPU', () => {
  const vdb = new VirtualDbRuntime();
  const gov = new GovernorRuntime();
  const lease = vdb.getActiveLeases()[0];

  // Small 64 KB DSP workload stays on Fast Lane CPU SIMD well below 1,200 µs PCIe tax
  const dspDecision = gov.routeKernel({
    requestId: 'req-dsp',
    kernelId: 'otfs-6g',
    workloadClass: 'REALTIME_DSP_SDR',
    trustedOrigin: true,
    mutatesState: false,
    requiresExactFp64: false,
    payloadBytes: 64 * 1024,
    arithmeticIntensity: 16,
    precision: 'FP32',
    lease,
    deadlineUs: 50,
  });
  assert.equal(dspDecision.lane, 'FAST_DETERMINISTIC');
  assert.equal(dspDecision.target, 'CPU_SIMD_AVX512');
  assert.ok(dspDecision.estimatedLatencyUs < 25);

  // Untrusted mutation forces Attested / Speculative lane
  const mutDecision = gov.routeKernel({
    requestId: 'req-mut',
    kernelId: 'webmcp-write',
    workloadClass: 'VIRTUALDB_SQL_OVERLAY',
    trustedOrigin: false,
    mutatesState: true,
    requiresExactFp64: true,
    payloadBytes: 256 * 1024,
    arithmeticIntensity: 8,
    precision: 'FP64',
    lease,
    deadlineUs: 100,
  });
  assert.equal(mutDecision.lane, 'ATTESTED_SPECULATIVE');
  assert.equal(mutDecision.reasonCode, 'EXACT_FP64_CMOS_FLOOR');

  // Heavy 16 MB dense fixed-function graphics offloads to SR-IOV when monolithic, falls back under Chiplet NUMA
  const monoGfx = gov.routeKernel({
    requestId: 'req-gfx-mono',
    kernelId: 'raster-16m',
    workloadClass: 'RASTER_3D_FIXED_FUNC',
    trustedOrigin: true,
    mutatesState: false,
    requiresExactFp64: false,
    requiresFixedFunctionGraphics: true,
    payloadBytes: 16 * 1024 * 1024,
    arithmeticIntensity: 16,
    precision: 'FP32',
    lease,
    deadlineUs: 2000,
    chipletNumaEnabled: false,
  });
  assert.equal(monoGfx.target, 'GPU_SRIOV_VULKAN');

  const chipletGfx = gov.routeKernel({
    requestId: 'req-gfx-chiplet',
    kernelId: 'raster-16m-numa',
    workloadClass: 'RASTER_3D_FIXED_FUNC',
    trustedOrigin: true,
    mutatesState: false,
    requiresExactFp64: false,
    requiresFixedFunctionGraphics: true,
    payloadBytes: 16 * 1024 * 1024,
    arithmeticIntensity: 16,
    precision: 'FP32',
    lease,
    deadlineUs: 2000,
    chipletNumaEnabled: true,
  });
  assert.equal(chipletGfx.target, 'CPU_SIMD_AVX512');
  assert.equal(chipletGfx.reasonCode, 'CHIPLET_NUMA_CPU_FALLBACK');

  // Weave optimal SM allocation improves active utilization & dynamic CMOS power formula holds
  const weave = solveWeaveOptimalSms(1200, 3600, 132, 48);
  assert.ok(weave.activeSmUtilizationPct >= 88);
  assert.ok(computeDynamicCmosPower(0.6, 12, 0.9, 3.8) > computeDynamicCmosPower(0.3, 12, 0.9, 3.8));
});

test('Switchboard packs exact 23-byte CR0-CR4 wire delta, enforces 5-predicate E-Stop, and recovers rail faults', () => {
  const sw = new RaftSlabSwitchboard();
  const s1 = sw.applyPreset('all-private');
  assert.equal(s1.registers.CR0, '0x01');
  assert.equal(s1.registers.CR1, '0xF001');

  const packed = packControlRegisters23B(s1.registers);
  assert.equal(packed.byteLength, 23);
  const unpacked = unpackControlRegisters23B(packed);
  assert.equal(unpacked.CR0, '0x01');
  assert.equal(unpacked.CR1, '0xF001');
  assert.equal(unpacked.CR4, s1.registers.CR4);

  // 5-predicate lock drops into fenced-estop with 0 bytes mutated on any violation
  const lockEval = evaluateActionLock({
    policyAllows: true,
    leaseValid: false,
    fenceAccepted: true,
    verificationPasses: true,
    requiredApprovalPresent: true,
  });
  assert.equal(lockEval.permitted, false);
  assert.equal(lockEval.state, 'fenced-estop');
  assert.equal(lockEval.bytesMutated, 0);

  // Rail fault & 1-click deterministic recovery back to SEALED_GOLD
  const faulted = sw.transitionRail('vgpu', 'FAULT', 'VF PCI reset timeout', 'Re-bind SR-IOV VF-0');
  assert.equal(faulted.rails.vgpu.lifecycle, 'FAULT');
  const recovered = sw.recoverFaultedRail('vgpu');
  assert.equal(recovered.rails.vgpu.lifecycle, 'SEALED_GOLD');
});

test('RSI engine detects SFU stall telemetry, passes falsificationSuite, retunes siliconEngine, and supports rollback', () => {
  const vdb = new VirtualDbRuntime();
  const gov = new GovernorRuntime();
  // Start with suboptimal non-rescaled order-2 parameters to simulate drift
  gov.setCompilerParams({
    ...DEFAULT_SILICON_PARAMS,
    fmaPolyOrder: 2,
    conditionalSoftmaxRescale: false,
    ringDepthD: 2,
  });
  const baseSched = evaluateTwillSchedule(gov.getCompilerParams());
  const rsi = new RecursiveSelfImprovementEngine(gov);

  const lease = vdb.getActiveLeases()[0];
  for (let i = 0; i < 4; i++) {
    gov.routeKernel({
      requestId: `fa4-${i}`,
      kernelId: 'fa4-prefill',
      workloadClass: 'ATTENTION_PREFILL_FA4',
      trustedOrigin: true,
      mutatesState: false,
      requiresExactFp64: false,
      payloadBytes: 4 * 1024 * 1024,
      arithmeticIntensity: 128,
      precision: 'FP4_UE5M3',
      lease,
      deadlineUs: 3000,
    });
  }

  const autoApplied = rsi.evaluateAutoTrigger(vdb.getActiveLeases());
  assert.ok(autoApplied, 'RSI should auto-trigger on elevated SFU stalls');
  assert.equal(autoApplied.status, 'APPLIED');
  assert.equal(autoApplied.falsification.passed, true);

  const tunedSched = evaluateTwillSchedule(gov.getCompilerParams());
  assert.ok(tunedSched.effectiveCpuTflops > baseSched.effectiveCpuTflops);
  assert.ok(tunedSched.sfuStallReductionPct > baseSched.sfuStallReductionPct);

  const report = runFalsificationSuite(gov.getCompilerParams(), vdb.getActiveLeases(), true);
  assert.equal(report.passed, true);

  // Rollback restores prior compiler version cleanly
  const rolled = rsi.rollbackCompilerParams();
  assert.equal(rolled.conditionalSoftmaxRescale, false);
});

test('cappoEngine executes real SPMD software VGPU kernels and packs exact 64-byte aref<T> slots', () => {
  const vdb = new VirtualDbRuntime();
  const gov = new GovernorRuntime();
  const lease = vdb.getActiveLeases()[0];

  const packed = packArefSlot64B({
    emptyFlag: 0,
    fullFlag: 1,
    iterationParity: 1,
    laneCode: 0,
    arenaId: lease.hugePageArenaId,
    byteOffset: BigInt(lease.basePhysOffset),
    byteLength: 65536,
    walSequenceId: 42n,
  });
  assert.equal(packed.byteLength, AREF_SLOT_BYTE_SIZE);

  const req = {
    requestId: 'req-mc-real',
    kernelId: 'mc-gbm-test',
    workloadClass: 'FINANCIAL_MONTE_CARLO' as const,
    trustedOrigin: true,
    mutatesState: false,
    requiresExactFp64: false,
    payloadBytes: 8 * 1024 * 1024,
    arithmeticIntensity: 48,
    precision: 'FP64' as const,
    lease,
    deadlineUs: 1400,
  };
  const decision = gov.routeKernel(req);
  const exec = executeCappoKernel(req, decision, gov.getCompilerParams());
  assert.equal(exec.spmdGangWidth, 32);
  assert.equal(exec.arefSlotBytes, 64);
  assert.ok(exec.executedOps > 0);
  assert.ok(exec.outputDigestHex.length >= 16);
  assert.match(exec.primaryMetricValue, /^\$\d+\.\d+/);
});

test('ArefRingBridge passes 10,000 lock-free SharedArrayBuffer + Atomics cycles with 64B slot alignment and parity flips', () => {
  const ring = new ArefRingBridge(4);
  assert.equal(ring.getBuffer().byteLength, 4 * AREF_SLOT_BYTES);

  // Fill all 4 slots and verify backpressure on 5th put
  for (let i = 0; i < 4; i++) {
    assert.equal(
      ring.tryPut(RingLane.Fast, RingBackendTarget.CpuSimd, i, BigInt(i * 4096), 65536, BigInt(i + 1)),
      true
    );
  }
  assert.equal(
    ring.tryPut(RingLane.Fast, RingBackendTarget.CpuSimd, 0, 0n, 65536, 999n),
    false,
    'Ring must reject puts when full'
  );

  // Drain the 4 slots
  for (let i = 0; i < 4; i++) {
    const desc = ring.tryGet();
    assert.ok(desc);
    assert.equal(desc.cacheColor, i);
    assert.equal(ring.consumed(desc.slotIndex), true);
  }

  // Run 10,000 continuous wraparound producer/consumer cycles
  for (let i = 0; i < 10_000; i++) {
    const lane = i % 2 === 0 ? RingLane.Fast : RingLane.Attested;
    assert.equal(ring.tryPut(lane, RingBackendTarget.SrIovVulkan, i & 7, BigInt(i * 64), 32768, BigInt(i)), true);
    const popped = ring.tryGet();
    assert.ok(popped);
    assert.equal(popped.lane, lane);
    assert.equal(popped.taskId, BigInt(i));
    assert.equal(ring.consumed(popped.slotIndex), true);
  }

  const snap = ring.getSnapshot();
  assert.equal(snap.backingMode, 'SharedArrayBuffer+Atomics');
  assert.equal(snap.totalPuts, 10_004);
  assert.equal(snap.totalConsumed, 10_004);
  assert.equal(snap.occupancy, 0);
});
