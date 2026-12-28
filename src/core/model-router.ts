// Tiered Model Router with SHA-256 LRU Cache & 3-Strike Escalation Protocol
// Integrates with SAIQ doctrine (Policy > Water > Latency > Carbon > Cost)

import crypto from "crypto";

export type ComplexityTier = "SIMPLE" | "MEDIUM" | "COMPLEX" | "REASONING";

export interface TierModelAssignment {
  tier: ComplexityTier;
  provider: string;
  model: string;
  estimatedCostPer1kUsd: number;
  escalatedFrom?: ComplexityTier;
  strikeCount: number;
  cacheKey: string;
  score: number;
  reasons: string[];
}

export interface CachedResponse {
  key: string;
  response: string;
  tier: ComplexityTier;
  model: string;
  createdAt: number;
  expiresAt: number;
  hits: number;
}

const TIER_ORDER: ComplexityTier[] = ["SIMPLE", "MEDIUM", "COMPLEX", "REASONING"];

const TIER_MODELS: Record<ComplexityTier, { provider: string; model: string; costPer1k: number }> = {
  SIMPLE: { provider: "google", model: "gemini-2.5-flash-lite", costPer1k: 0.0001 },
  MEDIUM: { provider: "google", model: "gemini-2.5-flash", costPer1k: 0.00035 },
  COMPLEX: { provider: "anthropic", model: "claude-sonnet-4-6", costPer1k: 0.003 },
  REASONING: { provider: "anthropic", model: "claude-opus-4-6", costPer1k: 0.015 },
};

const COMPLEX_KEYWORDS = [
  "refactor", "typescript", "smart contract", "solidity", "architecture", "compiler",
  "kernel", "cryptographic", "pqc", "merkle", "audit", "exploit", "vulnerability", "sql",
];

const REASONING_KEYWORDS = [
  "arbitrage", "contrapositive", "formal proof", "kriging", "variogram", "positive-definite",
  "game theory", "financial model", "hedging", "theorem", "invariant", "falsification",
];

const MEDIUM_KEYWORDS = [
  "summarize", "scrape", "extract", "compare", "analyze", "report", "translate", "draft",
];

export class TieredModelRouter {
  private readonly cache = new Map<string, CachedResponse>();
  private readonly strikeTracker = new Map<string, { hash: string; count: number }>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor(maxEntries = 200, ttlMs = 10 * 60 * 1000) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  public hashPrompt(prompt: string, contextTag = "default"): string {
    return crypto.createHash("sha256").update(`${contextTag}::${prompt.trim()}`).digest("hex");
  }

  public classifyAndRoute(prompt: string, sessionId = "global", contextTag = "default"): TierModelAssignment {
    const normalized = prompt.toLowerCase();
    const reasons: string[] = [];
    let score = 0;

    if (prompt.length > 1500) {
      score += 3;
      reasons.push("long_prompt");
    } else if (prompt.length > 350) {
      score += 1;
      reasons.push("medium_length");
    }

    if (REASONING_KEYWORDS.some((k) => normalized.includes(k))) {
      score += 6;
      reasons.push("reasoning_keyword");
    }
    if (COMPLEX_KEYWORDS.some((k) => normalized.includes(k))) {
      score += 4;
      reasons.push("complex_engineering_keyword");
    }
    if (MEDIUM_KEYWORDS.some((k) => normalized.includes(k))) {
      score += 2;
      reasons.push("medium_analysis_keyword");
    }
    if (/```|function\s+|class\s+|import\s+/.test(prompt)) {
      score += 3;
      reasons.push("code_block_detected");
    }

    let baseTier: ComplexityTier = "SIMPLE";
    if (score >= 6) baseTier = "REASONING";
    else if (score >= 4) baseTier = "COMPLEX";
    else if (score >= 2) baseTier = "MEDIUM";

    const cacheKey = this.hashPrompt(prompt, contextTag);

    // 3-Strike Escalation Protocol: 3 consecutive identical prompt hashes in the same session auto-escalates tier
    const prev = this.strikeTracker.get(sessionId);
    let strikeCount = 1;
    if (prev && prev.hash === cacheKey) {
      strikeCount = prev.count + 1;
    }
    this.strikeTracker.set(sessionId, { hash: cacheKey, count: strikeCount });

    let finalTier = baseTier;
    let escalatedFrom: ComplexityTier | undefined;
    if (strikeCount >= 3) {
      const idx = TIER_ORDER.indexOf(baseTier);
      const nextIdx = Math.min(TIER_ORDER.length - 1, idx + 2);
      if (nextIdx > idx) {
        escalatedFrom = baseTier;
        finalTier = TIER_ORDER[nextIdx];
        reasons.push(`three_strike_escalation(${strikeCount})`);
      }
    }

    const assigned = TIER_MODELS[finalTier];
    return {
      tier: finalTier,
      provider: assigned.provider,
      model: assigned.model,
      estimatedCostPer1kUsd: assigned.costPer1k,
      escalatedFrom,
      strikeCount,
      cacheKey,
      score,
      reasons: reasons.length > 0 ? reasons : ["baseline_simple"],
    };
  }

  public getCached(key: string): CachedResponse | null {
    const entry = this.cache.get(key);
    if (!entry) {
      this.cacheMisses++;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      this.cacheMisses++;
      return null;
    }
    // Refresh LRU order
    this.cache.delete(key);
    entry.hits++;
    this.cache.set(key, entry);
    this.cacheHits++;
    return entry;
  }

  public setCached(key: string, response: string, tier: ComplexityTier, model: string): CachedResponse {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.cache.delete(oldestKey);
    }
    const now = Date.now();
    const entry: CachedResponse = {
      key,
      response,
      tier,
      model,
      createdAt: now,
      expiresAt: now + this.ttlMs,
      hits: 0,
    };
    this.cache.set(key, entry);
    return entry;
  }

  public getStats() {
    const total = this.cacheHits + this.cacheMisses;
    return {
      entries: this.cache.size,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate: total > 0 ? Number((this.cacheHits / total).toFixed(4)) : 0,
    };
  }
}

export const defaultModelRouter = new TieredModelRouter();
