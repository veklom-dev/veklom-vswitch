// Real Post-Quantum + Hybrid Cryptography Engine
// NIST FIPS 203 (ML-KEM-768), NIST FIPS 204 (ML-DSA-65), NIST FIPS 202 (SHA3-512),
// Ed25519 Hybrid Signatures, and VNPAnchor.sol-compatible SHA-256 Merkle Roots.

import crypto from "crypto";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

export interface HybridPqcAttestation {
  algorithm: "ML-DSA-65+Ed25519-SHA3-512";
  nistStandard: "FIPS-204+RFC-8032+FIPS-202";
  payloadSha256: string;
  payloadSha3_512: string;
  mlDsa65SignatureHex: string;
  mlDsa65SignatureBytes: number;
  ed25519SignatureHex: string;
  keyFingerprint: string;
  signedAt: string;
}

export interface MlKemHandshakeResult {
  algorithm: "ML-KEM-768";
  nistStandard: "FIPS-203";
  verified: boolean;
  publicKeyBytes: number;
  cipherTextBytes: number;
  sharedSecretBytes: number;
  sharedSecretFingerprint: string;
  latencyMs: number;
  timestamp: string;
}

export interface PqcStatusSummary {
  ready: boolean;
  suite: string;
  standards: string[];
  keyFingerprint: string;
  mlKem768PublicKeyBytes: number;
  mlDsa65PublicKeyBytes: number;
  mlDsa65SignatureBytes: number;
  ed25519Active: boolean;
  sha3_512Active: boolean;
  initializedAt: string;
}

interface Keyring {
  kem: { publicKey: Uint8Array; secretKey: Uint8Array };
  dsa: { publicKey: Uint8Array; secretKey: Uint8Array };
  ed25519: crypto.KeyPairKeyObjectResult;
  keyFingerprint: string;
  initializedAt: string;
}

let cachedKeyring: Keyring | null = null;

function getKeyring(): Keyring {
  if (cachedKeyring) return cachedKeyring;
  const kem = ml_kem768.keygen();
  const dsa = ml_dsa65.keygen();
  const ed25519 = crypto.generateKeyPairSync("ed25519");
  const edPubDer = ed25519.publicKey.export({ type: "spki", format: "der" }) as Buffer;

  const keyFingerprint = crypto
    .createHash("sha3-512")
    .update(kem.publicKey)
    .update(dsa.publicKey)
    .update(edPubDer)
    .digest("hex")
    .slice(0, 32);

  cachedKeyring = {
    kem,
    dsa,
    ed25519,
    keyFingerprint,
    initializedAt: new Date().toISOString(),
  };
  return cachedKeyring;
}

function canonicalPayloadBytes(payload: unknown): Uint8Array {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return new TextEncoder().encode(text);
}

export function getPqcStatus(): PqcStatusSummary {
  const kr = getKeyring();
  return {
    ready: true,
    suite: "ML-KEM-768 + ML-DSA-65 + Ed25519 + SHA3-512",
    standards: ["NIST FIPS 203 (ML-KEM-768)", "NIST FIPS 204 (ML-DSA-65)", "NIST FIPS 202 (SHA3-512)", "RFC 8032 (Ed25519)"],
    keyFingerprint: kr.keyFingerprint,
    mlKem768PublicKeyBytes: kr.kem.publicKey.length,
    mlDsa65PublicKeyBytes: kr.dsa.publicKey.length,
    mlDsa65SignatureBytes: 3309,
    ed25519Active: true,
    sha3_512Active: crypto.getHashes().includes("sha3-512"),
    initializedAt: kr.initializedAt,
  };
}

export function runMlKemHandshake(): MlKemHandshakeResult {
  const kr = getKeyring();
  const start = performance.now();
  const { cipherText, sharedSecret } = ml_kem768.encapsulate(kr.kem.publicKey);
  const decapsulated = ml_kem768.decapsulate(cipherText, kr.kem.secretKey);
  const latencyMs = Number((performance.now() - start).toFixed(2));

  const verified =
    sharedSecret.length === decapsulated.length &&
    crypto.timingSafeEqual(Buffer.from(sharedSecret), Buffer.from(decapsulated));

  const sharedSecretFingerprint = crypto
    .createHash("sha3-512")
    .update(sharedSecret)
    .digest("hex")
    .slice(0, 32);

  return {
    algorithm: "ML-KEM-768",
    nistStandard: "FIPS-203",
    verified,
    publicKeyBytes: kr.kem.publicKey.length,
    cipherTextBytes: cipherText.length,
    sharedSecretBytes: sharedSecret.length,
    sharedSecretFingerprint,
    latencyMs,
    timestamp: new Date().toISOString(),
  };
}

export function signHybridPqc(payload: unknown): HybridPqcAttestation {
  const kr = getKeyring();
  const msgBytes = canonicalPayloadBytes(payload);
  const payloadSha256 = crypto.createHash("sha256").update(msgBytes).digest("hex");
  const payloadSha3_512 = crypto.createHash("sha3-512").update(msgBytes).digest("hex");

  const dsaSig = ml_dsa65.sign(msgBytes, kr.dsa.secretKey);
  const edSig = crypto.sign(null, Buffer.from(msgBytes), kr.ed25519.privateKey);

  return {
    algorithm: "ML-DSA-65+Ed25519-SHA3-512",
    nistStandard: "FIPS-204+RFC-8032+FIPS-202",
    payloadSha256,
    payloadSha3_512,
    mlDsa65SignatureHex: Buffer.from(dsaSig).toString("hex"),
    mlDsa65SignatureBytes: dsaSig.length,
    ed25519SignatureHex: edSig.toString("hex"),
    keyFingerprint: kr.keyFingerprint,
    signedAt: new Date().toISOString(),
  };
}

export function verifyHybridPqc(
  payload: unknown,
  attestation: HybridPqcAttestation
): { valid: boolean; mlDsa65Valid: boolean; ed25519Valid: boolean; digestMatch: boolean } {
  const kr = getKeyring();
  const msgBytes = canonicalPayloadBytes(payload);
  const actualSha3 = crypto.createHash("sha3-512").update(msgBytes).digest("hex");
  const digestMatch = actualSha3 === attestation.payloadSha3_512;

  let mlDsa65Valid = false;
  let ed25519Valid = false;

  try {
    const dsaSig = Uint8Array.from(Buffer.from(attestation.mlDsa65SignatureHex, "hex"));
    mlDsa65Valid = ml_dsa65.verify(dsaSig, msgBytes, kr.dsa.publicKey);
  } catch {
    mlDsa65Valid = false;
  }

  try {
    const edSig = Buffer.from(attestation.ed25519SignatureHex, "hex");
    ed25519Valid = crypto.verify(null, Buffer.from(msgBytes), kr.ed25519.publicKey, edSig);
  } catch {
    ed25519Valid = false;
  }

  return {
    valid: digestMatch && mlDsa65Valid && ed25519Valid,
    mlDsa65Valid,
    ed25519Valid,
    digestMatch,
  };
}

/**
 * Computes a deterministic SHA-256 binary Merkle root formatted as bytes32 (`0x...`)
 * for direct anchoring into `contracts/VNPAnchor.sol`.
 */
export function computeMerkleRoot(leafHashes: string[]): string {
  if (leafHashes.length === 0) {
    return "0x" + crypto.createHash("sha256").update("UACP_V5_GENESIS_EMPTY_MERKLE").digest("hex");
  }

  let level: Buffer[] = leafHashes.map((h) => {
    const clean = h.replace(/^0x/i, "");
    return /^[0-9a-fA-F]{64}$/.test(clean)
      ? Buffer.from(clean, "hex")
      : crypto.createHash("sha256").update(h).digest();
  });

  while (level.length > 1) {
    const next: Buffer[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1] ?? left;
      next.push(crypto.createHash("sha256").update(left).update(right).digest());
    }
    level = next;
  }

  return "0x" + level[0].toString("hex");
}
