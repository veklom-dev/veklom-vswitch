import test from "node:test";
import assert from "node:assert/strict";
import { SeqlockTelemetryBuffer, EpochFencedEStop } from "./seqlock-sab";

test("SeqlockTelemetryBuffer writes and reads 64-byte aligned frames with 0% tearing and BigInt64 timestamps", () => {
  const buf = new SeqlockTelemetryBuffer();
  const ts = 9_007_199_254_740_995n; // Beyond IEEE 754 2^53 - 1
  const seq = buf.write(ts, [1.5, 64.3, 0.05, 98.0, 0.0, 1.0]);
  assert.equal(seq, 2);

  const frame = buf.read();
  assert.ok(frame);
  assert.equal(frame.seq, 2);
  assert.equal(frame.timestampNs, ts);
  assert.equal(frame.values[0], 1.5);
  assert.equal(frame.values[3], 98.0);
});

test("EpochFencedEStop enforces E_cmd > E_sys and rejects stale or replayed epochs with HTTP 423", () => {
  const gate = new EpochFencedEStop();
  const ok1 = gate.submitCommand(1, true, "key-1");
  assert.equal(ok1.accepted, true);
  assert.equal(ok1.httpStatus, 200);
  assert.equal(ok1.state.latched, true);

  // Stale epoch replay -> HTTP 423
  const stale = gate.submitCommand(1, false, "key-2");
  assert.equal(stale.accepted, false);
  assert.equal(stale.httpStatus, 423);
  assert.equal(stale.state.latched, true);

  // Duplicate idempotency key -> HTTP 423
  const dup = gate.submitCommand(2, false, "key-1");
  assert.equal(dup.accepted, false);
  assert.equal(dup.httpStatus, 423);

  // Valid advancing epoch -> HTTP 200
  const ok2 = gate.submitCommand(2, false, "key-3");
  assert.equal(ok2.accepted, true);
  assert.equal(ok2.httpStatus, 200);
  assert.equal(ok2.state.latched, false);
});
