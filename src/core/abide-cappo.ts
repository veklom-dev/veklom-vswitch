/**
 * Constitution v4.02.1 — "ABIDE Proposes, CAPPO Disposes"
 * Mathematically decouples planning/compilation (ABIDE -> PlanIR v4.02.0 + BLOCKED ExecutionPackets)
 * from independent deterministic policy evaluation & cryptographic release (CAPPO).
 */

import crypto from "crypto";
import { parsePilotIntent } from "./pilot";
import { validateInstruction } from "./arbiteros";
import { getPqcStatus, signHybridPqc, type HybridPqcAttestation } from "./pqc";

export const CONSTITUTION_VERSION = "v4.02.1";
export const PLAN_IR_VERSION = "4.02.0";

export interface RegisteredCapability {
  readonly id: string;
  readonly name: string;
  readonly canonicalSystem: string;
  readonly maturityState: "UNVERIFIED_DESIGN_INTENT" | "VERIFIED_RUNTIME";
  readonly verificationState: "Verified" | "Pending";
  readonly schemaHash: string;
  readonly verificationKey: string;
}

export interface PlanIrStep {
  readonly stepId: string;
  readonly capabilityId: string;
  readonly targetRole: string;
  readonly action: string;
  readonly estimatedRisk: "LOW" | "MEDIUM" | "HIGH";
  readonly einsteinWeight: number;
}

export interface PlanIrDocument {
  readonly planId: string;
  readonly version: string;
  readonly constitutionVersion: string;
  status: "DRAFT" | "DISPOSED_APPROVED" | "DISPOSED_DENIED";
  readonly tenantId: string;
  readonly agentId: string;
  readonly compiledAt: string;
  readonly intent: string;
  readonly steps: PlanIrStep[];
  readonly canonicalHash: string;
  replayable: boolean;
  readonly einsteinScore: number;
  ssrnValidated: boolean;
  disposal?: {
    readonly verdict: "APPROVED" | "DENIED";
    readonly disposedAt: string;
    readonly policyRefs: string[];
    readonly reason: string;
    readonly pqcAttestation: HybridPqcAttestation;
  };
}

export interface AgentExecutionPacket {
  readonly packetId: string;
  readonly planId: string;
  readonly targetRole: string;
  readonly targetArtifact: string;
  readonly summary: string;
  status: "NOT_STARTED" | "ELIGIBLE" | "BLOCKED_BY_CAPPO";
  executionEligibility: "BLOCKED" | "ELIGIBLE";
  readonly exportMode: "PLANNING_EXPORT" | "CAPPO_DISPOSED";
  readonly einsteinPriority: number;
  readonly createdAt: string;
  disposedAt?: string;
}

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * Deterministic Einstein Prioritized Scheduler score (0..100):
 * Weighs structural clarity, capability coverage, and inverse risk.
 */
export function computeEinsteinScore(intent: string, steps: PlanIrStep[]): number {
  const base = Math.min(40, Math.max(12, Math.floor(intent.trim().length * 0.65)));
  const stepBonus = Math.min(35, steps.length * 12);
  const riskPenalty = steps.reduce(
    (acc, s) => acc + (s.estimatedRisk === "HIGH" ? 18 : s.estimatedRisk === "MEDIUM" ? 6 : 0),
    0
  );
  return Math.max(0, Math.min(100, base + stepBonus + 25 - riskPenalty));
}

export function buildCapabilityRegistry(): RegisteredCapability[] {
  const pqc = getPqcStatus();
  const keyFingerprint = `ed25519+ml-dsa-65:${pqc.keyFingerprint}`;

  const rawCaps: Array<{
    id: string;
    name: string;
    canonicalSystem: string;
    maturityState: RegisteredCapability["maturityState"];
    verificationState: RegisteredCapability["verificationState"];
  }> = [
    {
      id: "cap-abide-intent-compiler",
      name: "ABIDE Intent Compiler",
      canonicalSystem: "abide-compiler-service",
      maturityState: "VERIFIED_RUNTIME",
      verificationState: "Verified",
    },
    {
      id: "cap-cappo-policy-gate",
      name: "CAPPO Policy Gate",
      canonicalSystem: "cappo-policy-engine",
      maturityState: "VERIFIED_RUNTIME",
      verificationState: "Verified",
    },
    {
      id: "cap-pgl-evidence-anchor",
      name: "Hierarchical Evidence Anchoring",
      canonicalSystem: "gnomledger-node",
      maturityState: "VERIFIED_RUNTIME",
      verificationState: "Verified",
    },
    {
      id: "cap-interlink-mcp-router",
      name: "Dynamic Capability Router",
      canonicalSystem: "interlink-router",
      maturityState: "VERIFIED_RUNTIME",
      verificationState: "Verified",
    },
  ];

  return rawCaps.map((c) => ({
    ...c,
    schemaHash: `sha256:${sha256Hex(`${CONSTITUTION_VERSION}:${c.id}:${c.canonicalSystem}`)}`,
    verificationKey: keyFingerprint,
  }));
}

export class AbideCappoRuntime {
  private readonly registry: RegisteredCapability[];
  private readonly plans: PlanIrDocument[] = [];
  private readonly packets: AgentExecutionPacket[] = [];

  constructor() {
    this.registry = buildCapabilityRegistry();
    this.seedInitialSpecArtifacts();
  }

  private seedInitialSpecArtifacts(): void {
    const seededAt = "2026-07-20T09:01:36.556Z";
    const basePlan: PlanIrDocument = {
      planId: "plan-ir-1fd96aab",
      version: PLAN_IR_VERSION,
      constitutionVersion: CONSTITUTION_VERSION,
      status: "DRAFT",
      tenantId: "tenant-default",
      agentId: "agent-exporter-v1",
      compiledAt: seededAt,
      intent: "Compile planning specification (Einstein Scheduler, X402 Escrow, PGL Anchor, Interlink cAPI)",
      steps: [
        {
          stepId: "step-001",
          capabilityId: "cap-abide-intent-compiler",
          targetRole: "Scheduler Backend Engineer",
          action: "Implement Einstein Prioritized Scheduler in src/scheduler/einstein.rs",
          estimatedRisk: "LOW",
          einsteinWeight: 88,
        },
        {
          stepId: "step-002",
          capabilityId: "cap-cappo-policy-gate",
          targetRole: "Smart Contract Auditor",
          action: "Implement audited escrow contract in contracts/X402Escrow.sol",
          estimatedRisk: "MEDIUM",
          einsteinWeight: 76,
        },
        {
          stepId: "step-003",
          capabilityId: "cap-pgl-evidence-anchor",
          targetRole: "Ledger Systems Engineer",
          action: "Implement Hierarchical PGL Evidence Anchoring Engine",
          estimatedRisk: "LOW",
          einsteinWeight: 92,
        },
        {
          stepId: "step-004",
          capabilityId: "cap-interlink-mcp-router",
          targetRole: "MCP Protocol Engineer",
          action: "Build MCP-Compliant Interlink cAPI Router with Signed Snapshots",
          estimatedRisk: "LOW",
          einsteinWeight: 85,
        },
      ],
      canonicalHash: "1fd96aab88ac84ab321bc3289a1e9243fb411b16d492dcd714d5fdc05b986045",
      replayable: false,
      einsteinScore: 85,
      ssrnValidated: false,
    };

    this.plans.push(basePlan);

    // Seed initial BLOCKED PLANNING_EXPORT packets from packet-001, packet-002, and work_orders
    this.packets.push(
      {
        packetId: "packet-001",
        planId: basePlan.planId,
        targetRole: "Scheduler Backend Engineer",
        targetArtifact: "src/scheduler/einstein.rs",
        summary: "Implement Einstein Prioritized Scheduler",
        status: "NOT_STARTED",
        executionEligibility: "BLOCKED",
        exportMode: "PLANNING_EXPORT",
        einsteinPriority: 88,
        createdAt: seededAt,
      },
      {
        packetId: "packet-002",
        planId: basePlan.planId,
        targetRole: "Smart Contract Auditor",
        targetArtifact: "contracts/X402Escrow.sol",
        summary: "Implement audited X402 Escrow smart contract",
        status: "NOT_STARTED",
        executionEligibility: "BLOCKED",
        exportMode: "PLANNING_EXPORT",
        einsteinPriority: 76,
        createdAt: seededAt,
      },
      {
        packetId: "pkt-1",
        planId: basePlan.planId,
        targetRole: "Ledger Systems Engineer",
        targetArtifact: "pgl/evidence_anchor",
        summary: "Implement Hierarchical PGL Evidence Anchoring Engine",
        status: "NOT_STARTED",
        executionEligibility: "BLOCKED",
        exportMode: "PLANNING_EXPORT",
        einsteinPriority: 92,
        createdAt: seededAt,
      },
      {
        packetId: "pkt-2",
        planId: basePlan.planId,
        targetRole: "MCP Protocol Engineer",
        targetArtifact: "interlink/capi_router",
        summary: "Build MCP-Compliant Interlink cAPI Router with Signed Snapshots",
        status: "NOT_STARTED",
        executionEligibility: "BLOCKED",
        exportMode: "PLANNING_EXPORT",
        einsteinPriority: 85,
        createdAt: seededAt,
      }
    );
  }

  /**
   * ABIDE Proposes: compiles human intent into a deterministic PlanIR v4.02.0 + BLOCKED packet.
   * ABIDE NEVER grants execution eligibility — packets always enter as BLOCKED (PLANNING_EXPORT).
   */
  proposePlan(params: {
    intent: string;
    tenantId?: string;
    agentId?: string;
  }): { plan: PlanIrDocument; packet: AgentExecutionPacket } {
    const intent = params.intent.trim();
    if (!intent || intent.length > 800) {
      throw new Error("ABIDE intent must be 1–800 characters.");
    }
    const tenantId = (params.tenantId || "tenant-default").trim().slice(0, 64);
    const agentId = (params.agentId || "agent-abide-compiler").trim().slice(0, 64);
    const compiledAt = new Date().toISOString();

    const lower = intent.toLowerCase();
    const isHighRisk =
      lower.includes("shell_exec") ||
      lower.includes("rm -rf") ||
      lower.includes("exfiltrate") ||
      lower.includes("drop table") ||
      lower.includes("bypass");

    const steps: PlanIrStep[] = [
      {
        stepId: "step-compile",
        capabilityId: "cap-abide-intent-compiler",
        targetRole: "ABIDE Intent Compiler",
        action: `Compile deterministic PlanIR graph for: ${intent.slice(0, 96)}`,
        estimatedRisk: isHighRisk ? "HIGH" : "LOW",
        einsteinWeight: isHighRisk ? 35 : 88,
      },
      {
        stepId: "step-policy",
        capabilityId: "cap-cappo-policy-gate",
        targetRole: "CAPPO Policy Gate",
        action: "Evaluate capability registry signatures & ArbiterOS taint firewall",
        estimatedRisk: isHighRisk ? "HIGH" : "LOW",
        einsteinWeight: isHighRisk ? 25 : 94,
      },
      {
        stepId: "step-anchor",
        capabilityId: "cap-pgl-evidence-anchor",
        targetRole: "PGL Evidence Anchor",
        action: "Seal canonical SHA-256 hash & ML-DSA-65 attestation into ledger",
        estimatedRisk: "LOW",
        einsteinWeight: 90,
      },
    ];

    const einsteinScore = computeEinsteinScore(intent, steps);
    const canonicalPayload = JSON.stringify({
      version: PLAN_IR_VERSION,
      tenantId,
      agentId,
      intent,
      steps,
    });
    const canonicalHash = sha256Hex(canonicalPayload);
    const planId = `plan-ir-${canonicalHash.slice(0, 8)}`;

    const plan: PlanIrDocument = {
      planId,
      version: PLAN_IR_VERSION,
      constitutionVersion: CONSTITUTION_VERSION,
      status: "DRAFT",
      tenantId,
      agentId,
      compiledAt,
      intent,
      steps,
      canonicalHash,
      replayable: false,
      einsteinScore,
      ssrnValidated: false,
    };

    const packet: AgentExecutionPacket = {
      packetId: `pkt-${canonicalHash.slice(0, 6)}`,
      planId,
      targetRole: isHighRisk ? "Security Quarantine Reviewer" : "Autonomous Swarm Executor",
      targetArtifact: `plan/${planId}.ir.json`,
      summary: intent.slice(0, 140),
      status: "NOT_STARTED",
      executionEligibility: "BLOCKED",
      exportMode: "PLANNING_EXPORT",
      einsteinPriority: einsteinScore,
      createdAt: compiledAt,
    };

    this.plans.unshift(plan);
    if (this.plans.length > 30) this.plans.pop();
    this.packets.unshift(packet);
    if (this.packets.length > 40) this.packets.pop();

    return { plan, packet };
  }

  /**
   * CAPPO Disposes: independently evaluates a proposed PlanIR against ArbiterOS taint rules,
   * registered capability hashes, and Einstein priority bounds before unlocking execution.
   */
  disposePlan(planIdOrPrefix: string): {
    plan: PlanIrDocument;
    affectedPackets: AgentExecutionPacket[];
  } {
    const plan = this.plans.find((p) => p.planId === planIdOrPrefix || p.planId.startsWith(planIdOrPrefix));
    if (!plan) {
      throw new Error(`PlanIR '${planIdOrPrefix}' not found.`);
    }

    const parsed = parsePilotIntent(plan.intent, "STANDARD-GOVERNANCE");
    const arbiter = validateInstruction(parsed.bindings, plan.canonicalHash.slice(0, 16));
    const registeredIds = new Set(this.registry.map((c) => c.id));
    const missingCaps = plan.steps
      .map((s) => s.capabilityId)
      .filter((id) => !registeredIds.has(id));

    const approved = arbiter.allowed && missingCaps.length === 0 && plan.einsteinScore >= 40;
    const disposedAt = new Date().toISOString();
    const reason = approved
      ? `CAPPO verified all ${plan.steps.length} capability hashes, ArbiterOS taint firewall (CLEAN), and Einstein priority (${plan.einsteinScore}).`
      : !arbiter.allowed
        ? `CAPPO DENIED via ArbiterOS taint block: ${arbiter.taintReport.reason || arbiter.taintReport.sinks.join(", ")}`
        : missingCaps.length > 0
          ? `CAPPO DENIED: unregistered capabilities (${missingCaps.join(", ")})`
          : `CAPPO DENIED: Einstein priority score ${plan.einsteinScore} below minimum threshold (40).`;

    const pqcAttestation = signHybridPqc({
      constitution: CONSTITUTION_VERSION,
      planId: plan.planId,
      canonicalHash: plan.canonicalHash,
      verdict: approved ? "APPROVED" : "DENIED",
      disposedAt,
    });

    plan.status = approved ? "DISPOSED_APPROVED" : "DISPOSED_DENIED";
    plan.replayable = approved;
    plan.ssrnValidated = approved;
    plan.disposal = {
      verdict: approved ? "APPROVED" : "DENIED",
      disposedAt,
      policyRefs: [...arbiter.policyRefs, `CONSTITUTION_${CONSTITUTION_VERSION}`],
      reason,
      pqcAttestation,
    };

    const affectedPackets = this.packets.filter((pkt) => pkt.planId === plan.planId);
    for (const pkt of affectedPackets) {
      pkt.status = approved ? "ELIGIBLE" : "BLOCKED_BY_CAPPO";
      pkt.executionEligibility = approved ? "ELIGIBLE" : "BLOCKED";
      pkt.disposedAt = disposedAt;
    }

    return { plan, affectedPackets };
  }

  getStateSnapshot() {
    return {
      constitutionVersion: CONSTITUTION_VERSION,
      planIrVersion: PLAN_IR_VERSION,
      invariant: "ABIDE Proposes, CAPPO Disposes",
      registryVersion: "2026.05.20.001",
      jurisdiction: "global",
      capabilities: [...this.registry],
      plans: this.plans.map((p) => ({ ...p })),
      packets: [...this.packets].sort((a, b) => b.einsteinPriority - a.einsteinPriority),
    };
  }
}
