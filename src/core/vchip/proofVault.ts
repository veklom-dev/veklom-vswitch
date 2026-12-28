/**
 * Real Disk-Hashed V-Chip & VLink Proof Vault Indexer
 * Scans real `*_proof_*.json` and `*_benchmark_*.json` files in `public/assets/aistudio/`,
 * computes live SHA-256 digests, and extracts structured pass/fail metadata.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

export interface VerifiedProofArtifact {
  readonly id: string;
  readonly filename: string;
  readonly category: "V-Chip Silicon" | "Falsification" | "VLink / Consensus" | "Benchmark";
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly status: "VERIFIED_PASS" | "RECORDED" | "FAIL";
  readonly summary: string;
  readonly highlights: Record<string, string | number | boolean>;
}

function classifyProofCategory(name: string): VerifiedProofArtifact["category"] {
  if (name.includes("benchmark")) return "Benchmark";
  if (name.includes("vchip") || name.includes("superpowers") || name.includes("c_assembly")) return "V-Chip Silicon";
  if (name.includes("vlink") || name.includes("vfrac") || name.includes("p2p") || name.includes("partition") || name.includes("mars")) {
    return "VLink / Consensus";
  }
  return "Falsification";
}

function cleanDisplayId(filename: string): string {
  return filename
    .replace(/_[0-9a-f]{8}\.json$/i, "")
    .replace(/\.json$/i, "");
}

function extractProofMetadata(parsed: Record<string, unknown>): {
  status: VerifiedProofArtifact["status"];
  summary: string;
  highlights: Record<string, string | number | boolean>;
} {
  const highlights: Record<string, string | number | boolean> = {};
  let status: VerifiedProofArtifact["status"] = "RECORDED";

  const boolPassKeys = ["all_passed", "passed", "verified", "ok", "invariant_held", "tamper_detected", "sealed"];
  for (const k of boolPassKeys) {
    if (typeof parsed[k] === "boolean") {
      highlights[k] = parsed[k] as boolean;
      status = parsed[k] ? "VERIFIED_PASS" : "FAIL";
      break;
    }
  }

  if (status === "RECORDED" && typeof parsed.verdict === "string") {
    const v = parsed.verdict.toUpperCase();
    highlights.verdict = parsed.verdict;
    if (v.includes("PASS") || v.includes("SEAL") || v.includes("VERIFIED") || v.includes("PROVEN")) {
      status = "VERIFIED_PASS";
    } else if (v.includes("FAIL")) {
      status = "FAIL";
    }
  }

  if (status === "RECORDED" && typeof parsed.status === "string") {
    const s = parsed.status.toUpperCase();
    highlights.status = parsed.status;
    if (s.includes("PASS") || s.includes("OK") || s.includes("VERIFIED") || s.includes("SEALED")) {
      status = "VERIFIED_PASS";
    }
  }

  // Pull up to 4 concise scalar telemetry keys
  const interestingKeys = [
    "suite",
    "test_count",
    "tests_passed",
    "total_tests",
    "iterations",
    "operations",
    "duration_seconds",
    "total_duration_seconds",
    "speedup",
    "latency_us",
    "p99_us",
    "violations",
    "falsifications",
  ];
  for (const key of interestingKeys) {
    const val = parsed[key];
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
      highlights[key] = val;
    }
    if (Object.keys(highlights).length >= 5) break;
  }

  // Handle nested results array (like all_superpowers_end_to_end_proof)
  if (Array.isArray(parsed.results)) {
    const passedCount = parsed.results.filter(
      (r) => r && typeof r === "object" && (r as Record<string, unknown>).passed === true
    ).length;
    highlights.subtests = `${passedCount}/${parsed.results.length} passed`;
    if (passedCount === parsed.results.length && parsed.results.length > 0 && status === "RECORDED") {
      status = "VERIFIED_PASS";
    }
  }

  const summary =
    typeof parsed.summary === "string"
      ? parsed.summary
      : typeof parsed.suite === "string"
        ? parsed.suite
        : typeof parsed.description === "string"
          ? parsed.description
          : `${Object.keys(parsed).length} top-level fields hashed from disk`;

  return { status, summary: summary.slice(0, 140), highlights };
}

export function scanVerifiedProofVault(baseDir = path.resolve(process.cwd(), "public/assets/aistudio")): {
  vaultDir: string;
  totalArtifacts: number;
  verifiedPassCount: number;
  merkleChainHash: string;
  artifacts: VerifiedProofArtifact[];
} {
  if (!fs.existsSync(baseDir)) {
    return {
      vaultDir: baseDir,
      totalArtifacts: 0,
      verifiedPassCount: 0,
      merkleChainHash: crypto.createHash("sha256").update("empty-vault").digest("hex"),
      artifacts: [],
    };
  }

  const files = fs
    .readdirSync(baseDir)
    .filter((f) => f.endsWith(".json") && (f.includes("proof") || f.includes("benchmark") || f.includes("vchip_experiment")))
    .sort();

  const artifacts: VerifiedProofArtifact[] = [];
  const chainHasher = crypto.createHash("sha256");

  for (const filename of files) {
    const fullPath = path.join(baseDir, filename);
    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile() || stat.size > 5 * 1024 * 1024) continue;
      const raw = fs.readFileSync(fullPath);
      const sha256 = crypto.createHash("sha256").update(raw).digest("hex");
      chainHasher.update(filename).update(":").update(sha256).update("\n");

      let parsed: Record<string, unknown> = {};
      try {
        const obj = JSON.parse(raw.toString("utf8"));
        if (obj && typeof obj === "object" && !Array.isArray(obj)) {
          parsed = obj as Record<string, unknown>;
        }
      } catch {
        // leave parsed empty
      }

      const meta = extractProofMetadata(parsed);
      artifacts.push({
        id: cleanDisplayId(filename),
        filename,
        category: classifyProofCategory(filename),
        sizeBytes: stat.size,
        sha256,
        status: meta.status,
        summary: meta.summary,
        highlights: meta.highlights,
      });
    } catch {
      // skip unreadable files
    }
  }

  return {
    vaultDir: "public/assets/aistudio",
    totalArtifacts: artifacts.length,
    verifiedPassCount: artifacts.filter((a) => a.status === "VERIFIED_PASS").length,
    merkleChainHash: chainHasher.digest("hex"),
    artifacts,
  };
}
