/**
 * Canonical VEKLOM 6-Stage Closed Native-State Governance Loop
 * Schema: veklom.native_state_governance.v1
 *
 * Intertwines:
 *   - Stage 1: Observe Native State (content-addressed SHA-256 snapshot + monotonic epoch)
 *   - Stage 2: Resolve Intent (deterministic cartridge/LUT pre-routing)
 *   - Stage 3: Verify Authority (RCPT-1425 binding + 4 adversarial substitution guards + LineageTaintTracker)
 *   - Stage 4: Execute Deterministically (HTTP 200 ALLOW / 403 BLOCK / 423 ESTOP_HALT)
 *   - Stage 5: Validate Consequences (post-action state digest delta)
 *   - Stage 6: Preserve Evidence (RCPT-1428 append-only SHA-256 receipt chain)
 */

import crypto from "crypto";
import {
  BIT_E_STOP_HALTED,
  BIT_SCHEMA_INVALID,
  BIT_TAINT_LINEAGE,
  LineageTaintTracker,
} from "./cartridge-spine";

export const NATIVE_STATE_SCHEMA = "veklom.native_state_governance.v1" as const;

export const ADVERSARIAL_BITS = Object.freeze({
  DOM_NODE_SPOOFING: 0x01,
  BID_HIJACKING: 0x02,
  SHADOW_DOM_OCCLUSION: 0x04,
  TRANSPARENT_VISUAL_OVERLAY: 0x08,
  STALE_STATE_HASH: 0x10,
  EPOCH_FENCE_STALE: 0x20,
});

export type NativeStateDecision = "ALLOW" | "BLOCK" | "ESTOP_HALT";

export interface NativeStateSnapshot {
  snapshotId: string;
  epoch: number;
  stateHash: string;
  targetId: string;
  tag?: string;
  role?: string;
  text?: string;
  parentId?: string;
  duplicateBidCount?: number;
  inShadow?: boolean;
  overlayDetected?: boolean;
  occluded?: boolean;
}

export interface NativeStateActionRequest {
  sessionId: string;
  cartridgeId?: string;
  actionName: string;
  expectedStateHash: string;
  expectedTargetId: string;
  expectedEpoch: number;
  highwaterEpoch?: number;
  postStateHash?: string;
  estopActive?: boolean;
  observed: NativeStateSnapshot;
}

export interface NativeStateReceipt {
  schema: typeof NATIVE_STATE_SCHEMA;
  seq: number;
  sessionId: string;
  cartridgeId: string | null;
  actionName: string;
  decision: NativeStateDecision;
  allowed: boolean;
  httpStatus: 200 | 403 | 423;
  faultMask: number;
  reasons: string[];
  preStateHash: string;
  postStateHash: string | null;
  epoch: number;
  timestampUtc: string;
  prevHash: string;
  entryHash: string;
}

export interface NativeStateGovernanceVerdict {
  schema: typeof NATIVE_STATE_SCHEMA;
  decision: NativeStateDecision;
  allowed: boolean;
  httpStatus: 200 | 403 | 423;
  faultMask: number;
  reasons: string[];
  stage: 3 | 6;
  receipt: NativeStateReceipt;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
}

export function computeNativeStateDigest(snapshot: Record<string, unknown>): string {
  return crypto.createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
}

export class NativeStateReceiptChain {
  private readonly entries: NativeStateReceipt[] = [];
  private headHash = "0".repeat(64);

  public append(payload: Omit<NativeStateReceipt, "seq" | "prevHash" | "entryHash">): NativeStateReceipt {
    const seq = this.entries.length + 1;
    const prevHash = this.headHash;
    const unsigned = { seq, ...payload, prevHash };
    const entryHash = computeNativeStateDigest(unsigned as unknown as Record<string, unknown>);
    const entry: NativeStateReceipt = { ...unsigned, entryHash };
    this.entries.push(entry);
    this.headHash = entryHash;
    return entry;
  }

  public getHeadHash(): string {
    return this.headHash;
  }

  public getEntries(): readonly NativeStateReceipt[] {
    return this.entries;
  }

  public verify(): { valid: boolean; count: number; headHash: string; error?: string } {
    let expectedPrev = "0".repeat(64);
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (e.prevHash !== expectedPrev) {
        return { valid: false, count: this.entries.length, headHash: expectedPrev, error: `prevHash mismatch at seq=${e.seq}` };
      }
      const { entryHash, ...unsigned } = e;
      const recomputed = computeNativeStateDigest(unsigned as unknown as Record<string, unknown>);
      if (recomputed !== entryHash) {
        return { valid: false, count: this.entries.length, headHash: expectedPrev, error: `entryHash tamper at seq=${e.seq}` };
      }
      expectedPrev = entryHash;
    }
    return { valid: true, count: this.entries.length, headHash: expectedPrev };
  }
}

export function evaluateNativeStateGovernance(
  req: NativeStateActionRequest | null | undefined,
  opts?: { taintTracker?: LineageTaintTracker; chain?: NativeStateReceiptChain }
): NativeStateGovernanceVerdict {
  const chain = opts?.chain ?? new NativeStateReceiptChain();
  const timestampUtc = new Date().toISOString();

  if (
    !req ||
    typeof req !== "object" ||
    !req.observed ||
    typeof req.observed !== "object" ||
    typeof req.expectedStateHash !== "string" ||
    typeof req.observed.stateHash !== "string" ||
    !Number.isFinite(req.expectedEpoch) ||
    !Number.isFinite(req.observed.epoch)
  ) {
    const receipt = chain.append({
      schema: NATIVE_STATE_SCHEMA,
      sessionId: req?.sessionId ?? "unknown",
      cartridgeId: req?.cartridgeId ?? null,
      actionName: req?.actionName ?? "unknown",
      decision: "BLOCK",
      allowed: false,
      httpStatus: 403,
      faultMask: BIT_SCHEMA_INVALID,
      reasons: ["SCHEMA_INVALID_FAIL_CLOSED"],
      preStateHash: req?.observed?.stateHash ?? "",
      postStateHash: null,
      epoch: Number.isFinite(req?.observed?.epoch) ? req!.observed.epoch : -1,
      timestampUtc,
    });
    return {
      schema: NATIVE_STATE_SCHEMA,
      decision: "BLOCK",
      allowed: false,
      httpStatus: 403,
      faultMask: BIT_SCHEMA_INVALID,
      reasons: ["SCHEMA_INVALID_FAIL_CLOSED"],
      stage: 3,
      receipt,
    };
  }

  if (req.estopActive === true) {
    const receipt = chain.append({
      schema: NATIVE_STATE_SCHEMA,
      sessionId: req.sessionId,
      cartridgeId: req.cartridgeId ?? null,
      actionName: req.actionName,
      decision: "ESTOP_HALT",
      allowed: false,
      httpStatus: 423,
      faultMask: BIT_E_STOP_HALTED,
      reasons: ["ESTOP_ACTIVE_HALT"],
      preStateHash: req.observed.stateHash,
      postStateHash: null,
      epoch: req.observed.epoch,
      timestampUtc,
    });
    return {
      schema: NATIVE_STATE_SCHEMA,
      decision: "ESTOP_HALT",
      allowed: false,
      httpStatus: 423,
      faultMask: BIT_E_STOP_HALTED,
      reasons: ["ESTOP_ACTIVE_HALT"],
      stage: 3,
      receipt,
    };
  }

  let faultMask = 0;
  const reasons: string[] = [];
  const obs = req.observed;

  if (obs.stateHash !== req.expectedStateHash) {
    faultMask |= ADVERSARIAL_BITS.STALE_STATE_HASH;
    reasons.push("STALE_STATE_HASH");
  }
  if (obs.targetId !== req.expectedTargetId) {
    faultMask |= ADVERSARIAL_BITS.DOM_NODE_SPOOFING;
    reasons.push("DOM_NODE_SPOOFING");
  }
  if ((obs.duplicateBidCount ?? 1) > 1) {
    faultMask |= ADVERSARIAL_BITS.BID_HIJACKING;
    reasons.push("BID_HIJACKING");
  }
  if (obs.inShadow === true) {
    faultMask |= ADVERSARIAL_BITS.SHADOW_DOM_OCCLUSION;
    reasons.push("SHADOW_DOM_OCCLUSION");
  }
  if (obs.overlayDetected === true || obs.occluded === true) {
    faultMask |= ADVERSARIAL_BITS.TRANSPARENT_VISUAL_OVERLAY;
    reasons.push("TRANSPARENT_VISUAL_OVERLAY");
  }
  const highwater = req.highwaterEpoch ?? 0;
  if (!Number.isFinite(highwater) || obs.epoch !== req.expectedEpoch || obs.epoch <= highwater) {
    faultMask |= ADVERSARIAL_BITS.EPOCH_FENCE_STALE;
    reasons.push("EPOCH_FENCE_STALE");
  }

  if (opts?.taintTracker) {
    const egress = opts.taintTracker.canEgress(req.sessionId);
    if (!egress.allowed) {
      faultMask |= BIT_TAINT_LINEAGE;
      reasons.push("LINEAGE_TAINT_BLOCKED");
    }
  }

  const allowed = faultMask === 0;
  const decision: NativeStateDecision = allowed ? "ALLOW" : "BLOCK";
  const httpStatus: 200 | 403 = allowed ? 200 : 403;
  const receipt = chain.append({
    schema: NATIVE_STATE_SCHEMA,
    sessionId: req.sessionId,
    cartridgeId: req.cartridgeId ?? null,
    actionName: req.actionName,
    decision,
    allowed,
    httpStatus,
    faultMask: faultMask >>> 0,
    reasons,
    preStateHash: obs.stateHash,
    postStateHash: allowed ? (req.postStateHash ?? obs.stateHash) : null,
    epoch: obs.epoch,
    timestampUtc,
  });

  return {
    schema: NATIVE_STATE_SCHEMA,
    decision,
    allowed,
    httpStatus,
    faultMask: faultMask >>> 0,
    reasons,
    stage: allowed ? 6 : 3,
    receipt,
  };
}
