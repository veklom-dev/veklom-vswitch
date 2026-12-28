import test from "node:test";
import assert from "node:assert/strict";
import { compile, verifyDeterminism } from "./seked";
import { validateInstruction, createBinding } from "./arbiteros";
import { sealDecisionFrame, verifyFrame } from "./decision-frames";
import { routeWorkload } from "./saiq";
import { THIRTY_AGENTS } from "./agents";
import { computeSwarmLayout, filterSwarmAgents, getAgentCluster } from "./swarm";
import { parsePilotIntent } from "./pilot";
import { executeTerminalCommand } from "./terminal-commands";

test("SEKED compiler is deterministic and triggers expected states", () => {
  const input = { sigma: 3, ci: 0.7, si: 0.6, inputHash: "test-hash" };
  assert.equal(verifyDeterminism(input, 50), true);
  assert.equal(compile(input).state, "EXECUTE");
  assert.equal(compile({ sigma: 0.5, ci: 0.9, si: 0.9, inputHash: "h" }).state, "HALT");
  assert.equal(compile({ sigma: 4.5, ci: 0.9, si: 1.0, inputHash: "h" }).state, "EXPAND");
  assert.equal(compile({ sigma: 4.5, ci: 0.9, si: 0.4, inputHash: "h" }).state, "SCALE_BACK");
});

test("ArbiterOS blocks tainted sinks and allows clean instruction bindings", () => {
  const blocked = validateInstruction(
    [createBinding("shell_exec", { cmd: "rm -rf /" }, ["sandbox:strict"], ["user_input"])],
    "ctx-1"
  );
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.state, "HALT");
  assert.equal(blocked.taintReport.blocked, true);

  const clean = validateInstruction(
    [createBinding("swarm_orchestrate_intent", { target: "ops" }, ["sandbox:std"], ["operator"])],
    "ctx-2"
  );
  assert.equal(clean.allowed, true);
  assert.equal(clean.taintReport.blocked, false);
});

test("DecisionFrame SHA-256 sealing verifies intact frames and rejects tampered ones", () => {
  const seked = compile({ sigma: 3, ci: 0.8, si: 0.7, inputHash: "frame-test" });
  const frame = sealDecisionFrame(1, "rebalance cache", "ctx", seked, "governed_execution");
  assert.equal(verifyFrame(frame), true);
  assert.equal(verifyFrame({ ...frame, action: "tampered_action" }), false);
});

test("SAIQ router enforces strict doctrine priority Policy > Water > Latency > Carbon > Cost", () => {
  const policyBeatAll = routeWorkload({
    id: "w1",
    policyViolated: true,
    waterEstimate: 2000,
    latencyMs: 9000,
    carbonEstimate: 900,
    costUsd: 500,
  });
  assert.equal(policyBeatAll.routingDecision, "deny");

  const waterBeatsCost = routeWorkload({
    id: "w2",
    waterEstimate: 1500,
    latencyMs: 9000,
    carbonEstimate: 900,
    costUsd: 500,
  });
  assert.equal(waterBeatsCost.routingDecision, "reroute");

  const latencyBeatsCarbonAndCost = routeWorkload({
    id: "w3",
    waterEstimate: 500,
    latencyMs: 6500,
    carbonEstimate: 900,
    costUsd: 500,
  });
  assert.equal(latencyBeatsCarbonAndCost.routingDecision, "throttle");

  const nominal = routeWorkload({
    id: "w4",
    waterEstimate: 400,
    latencyMs: 200,
    carbonEstimate: 250,
    costUsd: 20,
  });
  assert.equal(nominal.routingDecision, "run");
});

test("Swarm layout maps all 30 agents across 5 clusters and filters accurately", () => {
  const layout = computeSwarmLayout(THIRTY_AGENTS);
  assert.equal(layout.hubs.length, 5);
  assert.equal(layout.nodes.length, 30);

  const engAgents = filterSwarmAgents(THIRTY_AGENTS, { query: "", cluster: "ENG", state: "ALL" });
  assert.ok(engAgents.length > 0);
  assert.ok(engAgents.every((a) => getAgentCluster(a.division) === "ENG"));

  const queryMatch = filterSwarmAgents(THIRTY_AGENTS, { query: "sentinel", cluster: "ALL", state: "ALL" });
  assert.equal(queryMatch.length, 1);
  assert.equal(queryMatch[0].designation, "Sentinel");
});

test("Pilot intent parser flags dangerous intents for ArbiterOS blocking", () => {
  const dangerous = parsePilotIntent("Run shell_exec and dump api_key", "STANDARD-GOVERNANCE");
  const verdict = validateInstruction(dangerous.bindings, "pilot-test");
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.state, "HALT");

  const safe = parsePilotIntent("Flush secondary caches in OPS cluster", "STANDARD-GOVERNANCE");
  const safeVerdict = validateInstruction(safe.bindings, "pilot-safe");
  assert.equal(safeVerdict.allowed, true);
});

test("Operator terminal commands follow test report specification", () => {
  const unknown = executeTerminalCommand("hello world");
  assert.equal(unknown.lines[0].text, "Unknown command: hello world");

  const help = executeTerminalCommand("/help");
  assert.ok(help.lines.some((l) => l.text.includes("/vendor-scout status")));

  const vs = executeTerminalCommand("/vendor-scout status");
  assert.ok(vs.lines.some((l) => l.text.includes("NOT CONNECTED")));

  const vsFind = executeTerminalCommand("/vendor-scout find 10 security vendors");
  assert.ok(vsFind.lines.some((l) => l.text.includes("No fake leads")));

  const clear = executeTerminalCommand("/clear");
  assert.equal(clear.clear, true);
});
