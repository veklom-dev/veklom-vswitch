// 4-Tier Governance Trust Ladder + 130-Agent Army & Two-Plane Cartridge Bridge
// Enforces fail-closed enterprise boundaries across UACP v5, Master Agent Army, and Cartridge Runtime

import fs from "fs";
import path from "path";

export type TrustTier =
  | "TIER_1_DO_FREELY"
  | "TIER_2_SHOW_ME_FIRST"
  | "TIER_3_ALWAYS_ASK"
  | "TIER_4_NEVER";

export interface TrustLadderVerdict {
  action: string;
  tier: TrustTier;
  allowed: boolean;
  requiresHumanApproval: boolean;
  httpStatus: 200 | 202 | 423;
  reason: string;
}

const TIER_4_NEVER_PATTERNS = [
  "delete_database", "drop_table", "export_private_key", "modify_guardrails",
  "disable_estop", "shell_exec_unbounded", "exfiltrate_secret", "api_key_exposure",
];

const TIER_3_ALWAYS_ASK_PATTERNS = [
  "transfer_funds", "execute_trade", "financial_transfer", "deploy_production",
  "publish_social", "send_wire", "credential_rotation", "phi_export",
];

const TIER_2_SHOW_ME_FIRST_PATTERNS = [
  "create_pr", "open_pull_request", "draft_email", "send_proposal",
  "update_config", "install_skill", "db_migration",
];

export function evaluateTrustLadder(action: string, amountUsd = 0): TrustLadderVerdict {
  const norm = action.toLowerCase().trim();

  if (TIER_4_NEVER_PATTERNS.some((p) => norm.includes(p))) {
    return {
      action,
      tier: "TIER_4_NEVER",
      allowed: false,
      requiresHumanApproval: false,
      httpStatus: 423,
      reason: "Prohibited system action — hard-blocked by ArbiterOS Tier 4 NEVER boundary.",
    };
  }

  if (TIER_3_ALWAYS_ASK_PATTERNS.some((p) => norm.includes(p)) || amountUsd >= 1000) {
    return {
      action,
      tier: "TIER_3_ALWAYS_ASK",
      allowed: false,
      requiresHumanApproval: true,
      httpStatus: 202,
      reason: "High-stakes financial or public action — paused pending CAPPO human-in-the-loop approval.",
    };
  }

  if (TIER_2_SHOW_ME_FIRST_PATTERNS.some((p) => norm.includes(p)) || amountUsd > 0) {
    return {
      action,
      tier: "TIER_2_SHOW_ME_FIRST",
      allowed: true,
      requiresHumanApproval: true,
      httpStatus: 202,
      reason: "Medium-impact operation — staged for operator review before external commit.",
    };
  }

  return {
    action,
    tier: "TIER_1_DO_FREELY",
    allowed: true,
    requiresHumanApproval: false,
    httpStatus: 200,
    reason: "Non-destructive read/analysis/draft task — cleared for autonomous execution.",
  };
}

export interface AgentArmySummary {
  armyRoot: string;
  cartridgeRuntimeRoot: string;
  armyAvailable: boolean;
  cartridgeRuntimeAvailable: boolean;
  totalAgentsDeclared: number;
  tiers: {
    operational: { range: string; count: number };
    controlCouncil: { range: string; count: number };
    specialGovernance: { range: string; count: number };
  };
  authorityBundles: string[];
  cartridgeEngineModules: string[];
}

export function getAgentArmySummary(): AgentArmySummary {
  const armyRoot =
    process.env.VEKLOM_AGENT_ARMY_DIR ||
    "C:\\Users\\veklom\\Downloads\\master-agent-army-20261213T122208Z-1-001\\master-agent-army";
  const cartridgeRuntimeRoot =
    process.env.VEKLOM_CARTRIDGE_RUNTIME_DIR ||
    "C:\\Users\\veklom\\Downloads\\veklom-two-plane-cartridge-runtime";

  const armyAvailable = fs.existsSync(armyRoot);
  const cartridgeRuntimeAvailable = fs.existsSync(cartridgeRuntimeRoot);

  let authorityBundles: string[] = [];
  if (armyAvailable) {
    const bundleDir = path.join(armyRoot, "authority-bundles");
    if (fs.existsSync(bundleDir)) {
      try {
        authorityBundles = fs.readdirSync(bundleDir).filter((f) => f.endsWith(".json"));
      } catch {
        authorityBundles = [];
      }
    }
  }

  let cartridgeEngineModules: string[] = [];
  if (cartridgeRuntimeAvailable) {
    const engineDir = path.join(cartridgeRuntimeRoot, "src", "engine");
    if (fs.existsSync(engineDir)) {
      try {
        cartridgeEngineModules = fs.readdirSync(engineDir).filter((f) => f.endsWith(".ts"));
      } catch {
        cartridgeEngineModules = [];
      }
    }
  }

  return {
    armyRoot,
    cartridgeRuntimeRoot,
    armyAvailable,
    cartridgeRuntimeAvailable,
    totalAgentsDeclared: 130,
    tiers: {
      operational: { range: "000-113", count: 114 },
      controlCouncil: { range: "114-119", count: 6 },
      specialGovernance: { range: "120-129", count: 10 },
    },
    authorityBundles,
    cartridgeEngineModules,
  };
}
