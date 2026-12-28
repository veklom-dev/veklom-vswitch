import { test } from "node:test";
import assert from "node:assert/strict";
import { TieredModelRouter } from "./model-router";
import { evaluateTrustLadder, getAgentArmySummary } from "./trust-ladder";

test("TieredModelRouter classifies SIMPLE, MEDIUM, COMPLEX, and REASONING prompts accurately", () => {
  const router = new TieredModelRouter(10, 60_000);

  const simple = router.classifyAndRoute("format this date", "s1");
  assert.equal(simple.tier, "SIMPLE");

  const medium = router.classifyAndRoute("summarize this article for the team", "s2");
  assert.equal(medium.tier, "MEDIUM");

  const complex = router.classifyAndRoute("refactor the typescript kernel audit module", "s3");
  assert.equal(complex.tier, "COMPLEX");

  const reasoning = router.classifyAndRoute("build a formal proof for contrapositive arbitrage hedging with kriging", "s4");
  assert.equal(reasoning.tier, "REASONING");
});

test("TieredModelRouter enforces 3-strike escalation and SHA-256 LRU cache", () => {
  const router = new TieredModelRouter(2, 60_000);

  const r1 = router.classifyAndRoute("ping status", "loop-session");
  assert.equal(r1.tier, "SIMPLE");
  assert.equal(r1.strikeCount, 1);

  const r2 = router.classifyAndRoute("ping status", "loop-session");
  assert.equal(r2.strikeCount, 2);

  const r3 = router.classifyAndRoute("ping status", "loop-session");
  assert.equal(r3.strikeCount, 3);
  assert.equal(r3.escalatedFrom, "SIMPLE");
  assert.equal(r3.tier, "COMPLEX");

  router.setCached(r1.cacheKey, "OK", r1.tier, r1.model);
  const hit = router.getCached(r1.cacheKey);
  assert.ok(hit);
  assert.equal(hit.response, "OK");
  assert.equal(hit.hits, 1);
  assert.equal(router.getStats().hits, 1);
});

test("evaluateTrustLadder enforces all 4 governance tiers with fail-closed HTTP 423 on Tier 4", () => {
  assert.equal(evaluateTrustLadder("scan_market_news").tier, "TIER_1_DO_FREELY");
  assert.equal(evaluateTrustLadder("scan_market_news").httpStatus, 200);

  assert.equal(evaluateTrustLadder("open_pull_request").tier, "TIER_2_SHOW_ME_FIRST");
  assert.equal(evaluateTrustLadder("open_pull_request").httpStatus, 202);

  assert.equal(evaluateTrustLadder("execute_trade", 2500).tier, "TIER_3_ALWAYS_ASK");
  assert.equal(evaluateTrustLadder("execute_trade", 2500).allowed, false);

  const blocked = evaluateTrustLadder("delete_database");
  assert.equal(blocked.tier, "TIER_4_NEVER");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.httpStatus, 423);
});

test("getAgentArmySummary returns canonical 130-agent tier counts", () => {
  const summary = getAgentArmySummary();
  assert.equal(summary.totalAgentsDeclared, 130);
  assert.equal(
    summary.tiers.operational.count + summary.tiers.controlCouncil.count + summary.tiers.specialGovernance.count,
    130
  );
});
