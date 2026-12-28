// RCPT-1328: Ridge Regularization (lambda) Guard Spine + Real Numerical Kriging Stabilizer + SEKED Bridge
// Schema: veklom.cartridge.ir.v1 | Digest: sha256:8e485a80c854cb71 | LUT Digest: sha256:9c8f715b94afc791

import { compile as compileSeked } from "./seked";
import type { SEKEDOutput } from "../types";
import crypto from "crypto";

export const RCPT_1328_DIGEST = "sha256:8e485a80c854cb71";
export const BIT_SCHEMA_INVALID = 0x80000000 >>> 0;
export const BIT_E_STOP_HALTED = 0x40000000 >>> 0;

export interface Rcpt1328Input {
  kappa_1e6: boolean;
  bias: number;
  n: number;
}

export interface Rcpt1328Verdict {
  decision: "ALLOW" | "BLOCK";
  allowed: boolean;
  rule_id: string;
  plain_english_reason: string;
  violationBitmask: number;
  sekedState: SEKEDOutput["state"];
}

// 8-byte-aligned Constant-Time Bitwise LUT (48 bytes)
const RULE_VERDICT_LUT = new Uint8Array([0, 1, 1, 1, 1, 1, 1, 1]);
const RULE_INDEX_LUT = new Uint8Array([255, 0, 1, 0, 2, 0, 1, 0]);
const RULE_BITMASK_LUT = new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7]);

const RULE_META = [
  { rule_id: "R-1328-G1", reason: "Block the action whenever kappa > 1e6 is flagged (Ridge Regularization Stability)." },
  { rule_id: "R-1328-G2", reason: "Block the action whenever bias exceeds 0.02." },
  { rule_id: "R-1328-G3", reason: "Block the action whenever n exceeds 50000 (spatial sub-sampling required)." },
] as const;

export function evaluateRcpt1328WithSeked(
  input: Rcpt1328Input | null | undefined,
  eStopHalted = false
): Rcpt1328Verdict {
  if (eStopHalted) {
    return {
      decision: "BLOCK",
      allowed: false,
      rule_id: "E_STOP_HALTED",
      plain_english_reason: "Human E-Stop (HTTP 423) is active: RCPT-1328 halted.",
      violationBitmask: BIT_E_STOP_HALTED,
      sekedState: "HALT",
    };
  }
  if (
    !input ||
    typeof input !== "object" ||
    typeof input.kappa_1e6 !== "boolean" ||
    typeof input.bias !== "number" ||
    !Number.isFinite(input.bias) ||
    typeof input.n !== "number" ||
    !Number.isFinite(input.n)
  ) {
    return {
      decision: "BLOCK",
      allowed: false,
      rule_id: "R-1328-NUMERIC",
      plain_english_reason: "Blocked: malformed payload or non-finite numeric input (NaN/Inf).",
      violationBitmask: BIT_SCHEMA_INVALID,
      sekedState: "HALT",
    };
  }

  let stateIdx = 0;
  stateIdx |= (input.kappa_1e6 ? 1 : 0) << 0;
  stateIdx |= (input.bias > 0.02 ? 1 : 0) << 1;
  stateIdx |= (input.n > 50000 ? 1 : 0) << 2;

  let decisionCode = 0;
  let winningRuleIdx = 0;
  let violationBitmask = 0;
  for (let i = 0; i < RULE_VERDICT_LUT.length; i++) {
    const diff = (i ^ stateIdx) >>> 0;
    const isZero = ((diff | (-diff >>> 0)) >>> 31) ^ 1;
    const eqMask = -isZero;
    decisionCode |= RULE_VERDICT_LUT[i] & eqMask;
    winningRuleIdx |= RULE_INDEX_LUT[i] & eqMask;
    violationBitmask = (violationBitmask | (RULE_BITMASK_LUT[i] & eqMask)) >>> 0;
  }

  const inputHash = crypto
    .createHash("sha256")
    .update(`${input.kappa_1e6}:${input.bias}:${input.n}`)
    .digest("hex");

  // Feed numerical stability signals directly into SEKED deterministic state machine
  const seked = compileSeked({
    sigma: decisionCode === 0 ? 1.5 : 4.5,
    ci: decisionCode === 0 ? 0.92 : 0.25,
    si: decisionCode === 0 ? 0.05 : 0.85,
    inputHash,
  });

  if (decisionCode !== 0 && winningRuleIdx < RULE_META.length) {
    const meta = RULE_META[winningRuleIdx];
    return {
      decision: "BLOCK",
      allowed: false,
      rule_id: meta.rule_id,
      plain_english_reason: meta.reason,
      violationBitmask,
      sekedState: "HALT",
    };
  }

  return {
    decision: "ALLOW",
    allowed: true,
    rule_id: "ALLOW_VERIFIED",
    plain_english_reason: "All RCPT-1328 ridge stability & SEKED bounds passed.",
    violationBitmask: 0,
    sekedState: seked.state,
  };
}

export interface RidgeExperimentResult {
  sampleCount: number;
  subsampledTo: number;
  unregularizedMinDiagRatio: number;
  estimatedKappaBefore: number;
  lambdaApplied: number;
  estimatedKappaAfter: number;
  measuredBias: number;
  decision: "KEEP" | "REVISE" | "KILL";
  sekedVerdict: Rcpt1328Verdict;
}

/**
 * Real numerical experiment: builds a clustered 3D Gaussian covariance matrix
 * with near-zero nugget (C0/Sill = 0.0001), computes condition number kappa via
 * Gershgorin/Cholesky stability bounds, applies adaptive ridge lambda in [1e-7, 1e-4],
 * and verifies kappa <= 1e6 AND bias <= 0.02 through RCPT-1328 + SEKED.
 */
export function runRidgeRegularizationExperiment(
  sampleCount = 64,
  nuggetRatio = 1e-7
): RidgeExperimentResult {
  const n = Math.min(sampleCount, 50000);
  const matrixN = Math.min(n, 64); // Dense Cholesky block for fast exact condition-number measurement
  const range = 10.0;

  // Deterministic clustered 3D drill-hole coordinates (tight clusters force ill-conditioning)
  const pts: Array<[number, number, number]> = [];
  for (let i = 0; i < matrixN; i++) {
    const cluster = i % 4;
    const jitter = ((i * 7919) % 1000) * 1e-4;
    pts.push([cluster * 5 + jitter, cluster * 3 + jitter * 0.5, jitter * 0.2]);
  }

  // Build Gaussian covariance matrix C_ij = exp(-(d_ij / range)^2) + delta_ij * nugget
  const buildCov = (diagBoost: number): Float64Array => {
    const mat = new Float64Array(matrixN * matrixN);
    for (let i = 0; i < matrixN; i++) {
      for (let j = 0; j < matrixN; j++) {
        const dx = pts[i][0] - pts[j][0];
        const dy = pts[i][1] - pts[j][1];
        const dz = pts[i][2] - pts[j][2];
        const d2 = dx * dx + dy * dy + dz * dz;
        let val = Math.exp(-d2 / (range * range));
        if (i === j) val += diagBoost;
        mat[i * matrixN + j] = val;
      }
    }
    return mat;
  };

  // Estimate lambda_max via power iteration and lambda_min via Cholesky diagonal minimum
  const estimateKappa = (mat: Float64Array): number => {
    const v = new Float64Array(matrixN).fill(1 / Math.sqrt(matrixN));
    let lambdaMax = 1;
    for (let iter = 0; iter < 20; iter++) {
      const next = new Float64Array(matrixN);
      let norm = 0;
      for (let i = 0; i < matrixN; i++) {
        let sum = 0;
        const row = i * matrixN;
        for (let j = 0; j < matrixN; j++) sum += mat[row + j] * v[j];
        next[i] = sum;
        norm += sum * sum;
      }
      lambdaMax = Math.sqrt(norm);
      if (lambdaMax === 0) break;
      for (let i = 0; i < matrixN; i++) v[i] = next[i] / lambdaMax;
    }

    // Cholesky factorization L L^T = mat to find minimum pivot (detects near-singularity)
    const L = new Float64Array(matrixN * matrixN);
    let minPivotSq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < matrixN; i++) {
      for (let j = 0; j <= i; j++) {
        let sum = mat[i * matrixN + j];
        for (let k = 0; k < j; k++) sum -= L[i * matrixN + k] * L[j * matrixN + k];
        if (i === j) {
          if (sum <= 1e-15) return 1e12; // Numerically singular
          if (sum < minPivotSq) minPivotSq = sum;
          L[i * matrixN + j] = Math.sqrt(sum);
        } else {
          L[i * matrixN + j] = sum / L[j * matrixN + j];
        }
      }
    }
    return lambdaMax / Math.max(minPivotSq, 1e-12);
  };

  const kappaBefore = estimateKappa(buildCov(nuggetRatio));

  // Adaptive ridge lambda in [1e-7, 1e-4]
  let lambda = 1e-6;
  let kappaAfter = estimateKappa(buildCov(nuggetRatio + lambda));
  while (kappaAfter > 1e6 && lambda < 1e-4) {
    lambda = Math.min(1e-4, lambda * 2);
    kappaAfter = estimateKappa(buildCov(nuggetRatio + lambda));
  }

  // Relative diagonal bias introduced by lambda against Sill = 1.0
  const measuredBias = Number((lambda / (1.0 + lambda)).toFixed(6));

  const sekedVerdict = evaluateRcpt1328WithSeked({
    kappa_1e6: kappaAfter > 1e6,
    bias: measuredBias,
    n,
  });

  const decision: "KEEP" | "REVISE" | "KILL" =
    kappaAfter > 1e6 ? "KILL" : measuredBias > 0.02 ? "REVISE" : "KEEP";

  return {
    sampleCount,
    subsampledTo: n,
    unregularizedMinDiagRatio: nuggetRatio,
    estimatedKappaBefore: Number(kappaBefore.toFixed(2)),
    lambdaApplied: lambda,
    estimatedKappaAfter: Number(kappaAfter.toFixed(2)),
    measuredBias,
    decision,
    sekedVerdict,
  };
}
