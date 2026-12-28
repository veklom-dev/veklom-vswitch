import test from "node:test";
import assert from "node:assert/strict";
import {
  getPqcStatus,
  runMlKemHandshake,
  signHybridPqc,
  verifyHybridPqc,
  computeMerkleRoot,
} from "./pqc";

test("PQC engine initializes NIST FIPS 203/204 + Ed25519 hybrid suite", () => {
  const status = getPqcStatus();
  assert.equal(status.ready, true);
  assert.equal(status.mlKem768PublicKeyBytes, 1184);
  assert.equal(status.mlDsa65PublicKeyBytes, 1952);
  assert.equal(status.ed25519Active, true);
  assert.equal(status.sha3_512Active, true);
});

test("ML-KEM-768 real encapsulation & decapsulation produce matching shared secrets", () => {
  const hs = runMlKemHandshake();
  assert.equal(hs.algorithm, "ML-KEM-768");
  assert.equal(hs.verified, true);
  assert.equal(hs.cipherTextBytes, 1088);
  assert.equal(hs.sharedSecretBytes, 32);
  assert.equal(hs.sharedSecretFingerprint.length, 32);
});

test("ML-DSA-65 + Ed25519 hybrid signature verifies authentic payloads and rejects tampering", () => {
  const payload = { runId: "run-01", goal: "Verify sovereign state", seked: "EXECUTE" };
  const att = signHybridPqc(payload);
  assert.equal(att.mlDsa65SignatureBytes, 3309);

  const validCheck = verifyHybridPqc(payload, att);
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.mlDsa65Valid, true);
  assert.equal(validCheck.ed25519Valid, true);

  const tamperedCheck = verifyHybridPqc({ ...payload, seked: "HALT" }, att);
  assert.equal(tamperedCheck.valid, false);
  assert.equal(tamperedCheck.mlDsa65Valid, false);
});

test("computeMerkleRoot returns deterministic bytes32 root for VNPAnchor.sol", () => {
  const r1 = computeMerkleRoot(["alpha", "beta", "gamma"]);
  const r2 = computeMerkleRoot(["alpha", "beta", "gamma"]);
  const r3 = computeMerkleRoot(["alpha", "beta", "delta"]);

  assert.match(r1, /^0x[0-9a-f]{64}$/);
  assert.equal(r1, r2);
  assert.notEqual(r1, r3);
});
