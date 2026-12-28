// Single Sovereign Agent — Hot-Swappable Mission Profile Catalog & Speed-Dial Dispatcher
// Dynamically loads any of the 130 task/mission profiles on demand without spawning idle processes.

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { defaultModelRouter, type TierModelAssignment } from "./model-router";
import { evaluateTrustLadder, getAgentArmySummary, type TrustLadderVerdict } from "./trust-ladder";

export interface MissionProfileSummary {
  id: string;
  slug: string;
  title: string;
  category: string;
  filePath: string;
  sizeBytes: number;
  sha256: string;
}

export interface MissionDispatchRequest {
  goal: string;
  missionId?: string;
  action?: string;
  amountUsd?: number;
  sessionId?: string;
}

export interface MissionDispatchResult {
  dispatchId: string;
  timestamp: string;
  goal: string;
  selectedProfile: MissionProfileSummary | null;
  route: TierModelAssignment;
  trustVerdict: TrustLadderVerdict;
  cartridgeRuntimeAvailable: boolean;
  status: "DISPATCHED" | "STAGED_FOR_REVIEW" | "AWAITING_APPROVAL" | "BLOCKED";
}

function getDefaultArmyRoot(): string {
  return (
    process.env.VEKLOM_AGENT_ARMY_DIR ||
    "C:\\Users\\veklom\\Downloads\\master-agent-army-20261213T122208Z-1-001\\master-agent-army"
  );
}

function extractTitle(markdown: string, fallback: string): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

export function scanMissionProfiles(rootDir = getDefaultArmyRoot()): MissionProfileSummary[] {
  if (!fs.existsSync(rootDir)) return [];

  const results: MissionProfileSummary[] = [];
  const walk = (dir: string, category: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, category ? `${category}/${entry.name}` : entry.name);
      } else if (entry.isFile() && /^agent-\d{3}-.+\.md$/i.test(entry.name)) {
        try {
          const content = fs.readFileSync(fullPath, "utf8");
          const stat = fs.statSync(fullPath);
          const idMatch = entry.name.match(/^agent-(\d{3})-(.+)\.md$/i);
          if (!idMatch) continue;
          const id = idMatch[1];
          const slug = idMatch[2];
          const sha256 = crypto.createHash("sha256").update(content).digest("hex");
          results.push({
            id,
            slug,
            title: extractTitle(content, `${id} ${slug}`),
            category: category || "root",
            filePath: fullPath,
            sizeBytes: stat.size,
            sha256,
          });
        } catch {
          // Skip unreadable files without crashing catalog scan
        }
      }
    }
  };

  walk(rootDir, "");
  return results.sort((a, b) => a.id.localeCompare(b.id));
}

export function loadMissionProfile(idOrSlug: string, rootDir = getDefaultArmyRoot()): (MissionProfileSummary & { content: string }) | null {
  const profiles = scanMissionProfiles(rootDir);
  const norm = idOrSlug.trim().toLowerCase();
  const found = profiles.find(
    (p) => p.id === norm || p.slug.toLowerCase() === norm || `agent-${p.id}` === norm
  );
  if (!found) return null;
  try {
    const content = fs.readFileSync(found.filePath, "utf8");
    return { ...found, content };
  } catch {
    return null;
  }
}

export function matchMissionProfile(goal: string, profiles: MissionProfileSummary[]): MissionProfileSummary | null {
  if (profiles.length === 0) return null;
  const tokens = goal
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return profiles[0];

  let best: MissionProfileSummary | null = null;
  let bestScore = 0;

  for (const p of profiles) {
    const haystack = `${p.id} ${p.slug} ${p.title} ${p.category}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  return best || profiles[0];
}

export function dispatchMission(
  req: MissionDispatchRequest,
  rootDir = getDefaultArmyRoot()
): MissionDispatchResult {
  const profiles = scanMissionProfiles(rootDir);
  const selectedProfile = req.missionId
    ? profiles.find((p) => p.id === req.missionId || p.slug === req.missionId) || null
    : matchMissionProfile(req.goal, profiles);

  const route = defaultModelRouter.classifyAndRoute(
    req.goal,
    req.sessionId || "speed-dial",
    selectedProfile ? `mission:${selectedProfile.id}` : "mission:general"
  );

  const trustVerdict = evaluateTrustLadder(req.action || req.goal, req.amountUsd || 0);
  const army = getAgentArmySummary();

  let status: MissionDispatchResult["status"] = "DISPATCHED";
  if (trustVerdict.tier === "TIER_4_NEVER") status = "BLOCKED";
  else if (trustVerdict.tier === "TIER_3_ALWAYS_ASK") status = "AWAITING_APPROVAL";
  else if (trustVerdict.tier === "TIER_2_SHOW_ME_FIRST") status = "STAGED_FOR_REVIEW";

  const dispatchId = `dsp_${crypto
    .createHash("sha256")
    .update(`${req.goal}:${selectedProfile?.id || "none"}:${Date.now()}`)
    .digest("hex")
    .slice(0, 12)}`;

  return {
    dispatchId,
    timestamp: new Date().toISOString(),
    goal: req.goal,
    selectedProfile,
    route,
    trustVerdict,
    cartridgeRuntimeAvailable: army.cartridgeRuntimeAvailable,
    status,
  };
}
