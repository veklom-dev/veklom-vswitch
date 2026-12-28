// Governed Compute Execution + Autonomous Self-Healing Watchdog + Tool-Level RSI Engine
// Implements:
// 1. Ephemeral Single-Use Capability Permits (0 -> 1 deterministic state transition, zero replay)
// 2. Compute-Weighted Token Bucket C(a_i) = w_in*N_in + w_out*N_out + gamma_model + jittered backpressure
// 3. Proof/Policy Governed Ledger (PGL) hash chain: H(prev || receiptId || permitSig || deltaState)
// 4. Autonomous Tool-Level RSI Watchdog & 2-Seed Promotion Gate

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { runTwoSeedReplicationGate } from "./cartridge-spine";

export interface EphemeralPermit {
  permitId: string;
  agentId: string;
  targetResource: string;
  action: string;
  nonce: string;
  issuedAtMs: number;
  expiresAtMs: number;
  signature: string;
  state: 0 | 1; // 0 = unused, 1 = consumed (permanently invalidated)
  revokedInFlight: boolean;
}

export interface PglLedgerEntry {
  seq: number;
  timestamp: string;
  receiptId: string;
  permitSig: string;
  deltaState: string;
  prevHash: string;
  entryHash: string;
}

export class SingleUsePermitEngine {
  private readonly permits = new Map<string, EphemeralPermit>();
  private readonly signingSecret: string;
  private readonly ledger: PglLedgerEntry[] = [];
  private lastHash = "0000000000000000000000000000000000000000000000000000000000000000";
  private readonly persistPath?: string;

  constructor(
    signingSecret = process.env.VEKLOM_PERMIT_SECRET || "veklom-local-pgl-ephemeral-key",
    persistPath?: string
  ) {
    this.signingSecret = signingSecret;
    this.persistPath = persistPath;
    if (this.persistPath) {
      this.loadPersistedLedger();
    }
  }

  private loadPersistedLedger(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const lines = fs.readFileSync(this.persistPath, "utf8").split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const entry = JSON.parse(line) as PglLedgerEntry;
        if (entry && typeof entry.entryHash === "string") {
          this.ledger.push(entry);
          this.lastHash = entry.entryHash;
        }
      }
    } catch {
      // Fail-safe: keep in-memory state intact if file is unreadable
    }
  }

  private appendPersistedEntry(entry: PglLedgerEntry): void {
    if (!this.persistPath) return;
    try {
      fs.mkdirSync(path.dirname(this.persistPath), { recursive: true });
      fs.appendFileSync(this.persistPath, JSON.stringify(entry) + "\n", "utf8");
    } catch {
      // Non-fatal disk write error
    }
  }

  public issuePermit(
    agentId: string,
    targetResource: string,
    action: string,
    ttlMs = 30_000
  ): EphemeralPermit {
    const now = Date.now();
    const nonce = crypto.randomBytes(12).toString("hex");
    const expiresAtMs = now + Math.max(100, ttlMs);
    const payload = `${agentId}|${targetResource}|${action}|${nonce}|${expiresAtMs}`;
    const signature = crypto
      .createHmac("sha256", this.signingSecret)
      .update(payload)
      .digest("hex");
    const permitId = `prm_${signature.slice(0, 14)}`;

    const permit: EphemeralPermit = {
      permitId,
      agentId,
      targetResource,
      action,
      nonce,
      issuedAtMs: now,
      expiresAtMs,
      signature,
      state: 0,
      revokedInFlight: false,
    };
    this.permits.set(permitId, permit);
    return permit;
  }

  public revokeInFlight(permitId: string): boolean {
    const p = this.permits.get(permitId);
    if (!p || p.state === 1) return false;
    p.revokedInFlight = true;
    return true;
  }

  /**
   * Deterministic 0 -> 1 permit consumption.
   * Rejects unknown, expired, in-flight revoked, signature-mismatched, or already-consumed (replay) permits with HTTP 423.
   */
  public consumePermit(
    permitId: string,
    signature: string,
    deltaState: string
  ): { allowed: boolean; httpStatus: 200 | 423; reason: string; ledgerEntry?: PglLedgerEntry } {
    const p = this.permits.get(permitId);
    if (!p) {
      return { allowed: false, httpStatus: 423, reason: "FAIL_CLOSED: Unknown capability permit." };
    }
    if (p.signature !== signature) {
      return { allowed: false, httpStatus: 423, reason: "FAIL_CLOSED: Permit signature mismatch." };
    }
    if (p.revokedInFlight) {
      return { allowed: false, httpStatus: 423, reason: "FAIL_CLOSED: Permit revoked in flight." };
    }
    if (p.state === 1) {
      return {
        allowed: false,
        httpStatus: 423,
        reason: "IDEMPOTENCY_REPLAY_DENIED: Permit already transitioned 0 -> 1.",
      };
    }
    if (Date.now() > p.expiresAtMs) {
      return { allowed: false, httpStatus: 423, reason: "FAIL_CLOSED: Permit expired." };
    }

    // Atomic 0 -> 1 transition + append to tamper-evident PGL
    p.state = 1;
    const seq = this.ledger.length + 1;
    const receiptId = `pgl_${crypto.createHash("sha256").update(`${permitId}:${seq}`).digest("hex").slice(0, 12)}`;
    const entryHash = crypto
      .createHash("sha256")
      .update(`${this.lastHash}|${receiptId}|${p.signature}|${deltaState}`)
      .digest("hex");

    const entry: PglLedgerEntry = {
      seq,
      timestamp: new Date().toISOString(),
      receiptId,
      permitSig: p.signature,
      deltaState,
      prevHash: this.lastHash,
      entryHash,
    };
    this.lastHash = entryHash;
    this.ledger.push(entry);
    this.appendPersistedEntry(entry);

    return { allowed: true, httpStatus: 200, reason: "Permit consumed (0 -> 1) and anchored to PGL.", ledgerEntry: entry };
  }

  public getLedgerSnapshot() {
    return {
      entries: this.ledger.length,
      headHash: this.lastHash,
      recent: this.ledger.slice(-10),
    };
  }
}

/**
 * Compute-Weighted Token Bucket:
 * C(a_i) = w_in * N_in + w_out * N_out + gamma_model
 * B(t) = min(B_max, B(t0) + R * (t - t0))
 */
export class ComputeWeightedTokenBucket {
  private readonly maxCapacity: number;
  private readonly refillPerSec: number;
  private balance: number;
  private lastRefillMs: number;
  private consecutiveRejects = 0;

  constructor(maxCapacity = 100_000, refillPerSec = 10_000) {
    this.maxCapacity = maxCapacity;
    this.refillPerSec = refillPerSec;
    this.balance = maxCapacity;
    this.lastRefillMs = Date.now();
  }

  public computeCost(inputTokens: number, estOutputTokens: number, modelGamma = 50, wIn = 1.0, wOut = 3.0): number {
    return Math.ceil(wIn * Math.max(0, inputTokens) + wOut * Math.max(0, estOutputTokens) + Math.max(0, modelGamma));
  }

  public tryAcquire(
    inputTokens: number,
    estOutputTokens: number,
    modelGamma = 50
  ): {
    allowed: boolean;
    httpStatus: 200 | 429;
    cost: number;
    remainingBalance: number;
    retryAfterMs: number;
  } {
    const now = Date.now();
    const elapsedSec = Math.max(0, (now - this.lastRefillMs) / 1000);
    this.balance = Math.min(this.maxCapacity, this.balance + elapsedSec * this.refillPerSec);
    this.lastRefillMs = now;

    const cost = this.computeCost(inputTokens, estOutputTokens, modelGamma);
    if (this.balance >= cost) {
      this.balance -= cost;
      this.consecutiveRejects = 0;
      return {
        allowed: true,
        httpStatus: 200,
        cost,
        remainingBalance: Math.floor(this.balance),
        retryAfterMs: 0,
      };
    }

    this.consecutiveRejects++;
    const baseWait = Math.min(10_000, 100 * Math.pow(2, Math.min(6, this.consecutiveRejects)));
    const deterministicJitter = (cost % 73) + 17;
    return {
      allowed: false,
      httpStatus: 429,
      cost,
      remainingBalance: Math.floor(this.balance),
      retryAfterMs: baseWait + deterministicJitter,
    };
  }
}

export interface ToolRsiPromotionResult {
  toolId: string;
  candidateVersion: string;
  twoSeedZeroDrift: boolean;
  digest: string;
  promotedToDag: boolean;
  requiresHumanRolloutApproval: boolean;
  status: "PROMOTED_CANARY_READY" | "REJECTED_DRIFT_OR_BYPASS";
}

/**
 * Autonomous Tool-Level RSI Promotion Gate:
 * Verifies a candidate tool/cartridge update via 2-seed zero-drift replication
 * before marking it ready for canary/DAG promotion (Tier 3 human gate for prod push).
 */
export function evaluateToolRsiPromotion(
  toolId: string,
  candidateVersion: string,
  probesPerSeed = 500
): ToolRsiPromotionResult {
  const gate = runTwoSeedReplicationGate(toolId, probesPerSeed);
  return {
    toolId,
    candidateVersion,
    twoSeedZeroDrift: gate.zeroDrift,
    digest: gate.digestA,
    promotedToDag: gate.zeroDrift && gate.promotionStatus === "PROMOTED_VERIFIED",
    requiresHumanRolloutApproval: true,
    status: gate.zeroDrift ? "PROMOTED_CANARY_READY" : "REJECTED_DRIFT_OR_BYPASS",
  };
}

const defaultPglPath =
  process.env.VEKLOM_PGL_PERSIST === "false"
    ? undefined
    : path.join(process.cwd(), "data", "pgl-ledger.jsonl");

export const defaultPermitEngine = new SingleUsePermitEngine(undefined, defaultPglPath);
export const defaultComputeBucket = new ComputeWeightedTokenBucket();
