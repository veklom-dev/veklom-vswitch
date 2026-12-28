import type { AgentDefinition, AgentDivision, SwarmCluster } from "../types";

export const CLUSTER_META: Record<
  SwarmCluster,
  { code: SwarmCluster; label: string; angleDeg: number }
> = {
  ENG: { code: "ENG", label: "ENGINEERING", angleDeg: -22 },
  OPS: { code: "OPS", label: "OPS", angleDeg: 175 },
  RES: { code: "RES", label: "RESEARCH", angleDeg: -135 },
  REV: { code: "REV", label: "REVENUE", angleDeg: 42 },
  GRO: { code: "GRO", label: "GROWTH", angleDeg: 108 },
};

const DIVISION_TO_CLUSTER: Record<AgentDivision, SwarmCluster> = {
  "Code Engineering": "ENG",
  "Security Engineering": "ENG",
  "Cryptographic Ops": "ENG",
  "Experimental Ops": "ENG",
  "Builder Ops": "ENG",
  "Core Operations": "OPS",
  "Product Operations": "OPS",
  "Internal Governance": "OPS",
  "Compliance & Risk": "OPS",
  "Executive Governance": "OPS",
  "Knowledge Extraction": "RES",
  "Industry Research": "RES",
  "Predictive Governance": "RES",
  "Financial FinOps": "REV",
  "Competitive Intel": "REV",
  "Product Analytics": "REV",
  "Outreach & Comms": "GRO",
  "External Comms": "GRO",
};

export function getAgentCluster(division: AgentDivision): SwarmCluster {
  return DIVISION_TO_CLUSTER[division] || "OPS";
}

export interface SwarmHubNode {
  cluster: SwarmCluster;
  label: string;
  x: number;
  y: number;
  agentCount: number;
  activeCount: number;
  blockedCount: number;
}

export interface SwarmAgentNode {
  agent: AgentDefinition;
  cluster: SwarmCluster;
  x: number;
  y: number;
  hubX: number;
  hubY: number;
}

export interface SwarmLayout {
  core: { x: number; y: number };
  hubs: SwarmHubNode[];
  nodes: SwarmAgentNode[];
}

export function computeSwarmLayout(agents: AgentDefinition[]): SwarmLayout {
  const core = { x: 520, y: 245 };
  const hubRadiusX = 270;
  const hubRadiusY = 148;

  const clusterOrder: SwarmCluster[] = ["ENG", "OPS", "RES", "REV", "GRO"];
  const grouped: Record<SwarmCluster, AgentDefinition[]> = {
    ENG: [],
    OPS: [],
    RES: [],
    REV: [],
    GRO: [],
  };

  for (const agent of agents) {
    grouped[getAgentCluster(agent.division)].push(agent);
  }

  const hubs: SwarmHubNode[] = [];
  const nodes: SwarmAgentNode[] = [];

  for (const cluster of clusterOrder) {
    const meta = CLUSTER_META[cluster];
    const rad = (meta.angleDeg * Math.PI) / 180;
    const hubX = Math.round(core.x + Math.cos(rad) * hubRadiusX);
    const hubY = Math.round(core.y + Math.sin(rad) * hubRadiusY);
    const list = grouped[cluster];

    hubs.push({
      cluster,
      label: meta.label,
      x: hubX,
      y: hubY,
      agentCount: list.length,
      activeCount: list.filter((a) => a.status === "active").length,
      blockedCount: list.filter((a) => a.status === "blocked").length,
    });

    list.forEach((agent, idx) => {
      const innerRingCapacity = 6;
      const isOuter = idx >= innerRingCapacity;
      const ringIndex = isOuter ? idx - innerRingCapacity : idx;
      const ringTotal = isOuter
        ? Math.max(1, list.length - innerRingCapacity)
        : Math.min(innerRingCapacity, list.length);
      const orbitRadius = isOuter ? 84 : 52;
      const angleOffset = isOuter ? Math.PI / ringTotal : -Math.PI / 2;
      const angle = angleOffset + (ringIndex / ringTotal) * Math.PI * 2;

      nodes.push({
        agent,
        cluster,
        x: Math.round(hubX + Math.cos(angle) * orbitRadius),
        y: Math.round(hubY + Math.sin(angle) * orbitRadius),
        hubX,
        hubY,
      });
    });
  }

  return { core, hubs, nodes };
}

export interface SwarmFilterOptions {
  query: string;
  cluster: "ALL" | SwarmCluster;
  state: "ALL" | "active" | "idle" | "blocked";
}

export function filterSwarmAgents(
  agents: AgentDefinition[],
  filters: SwarmFilterOptions
): AgentDefinition[] {
  const q = filters.query.trim().toLowerCase();
  return agents.filter((agent) => {
    const cluster = getAgentCluster(agent.division);
    if (filters.cluster !== "ALL" && cluster !== filters.cluster) return false;
    if (filters.state !== "ALL" && agent.status !== filters.state) return false;
    if (!q) return true;
    return (
      agent.designation.toLowerCase().includes(q) ||
      agent.division.toLowerCase().includes(q) ||
      agent.responsibility.toLowerCase().includes(q) ||
      cluster.toLowerCase().includes(q) ||
      `#${agent.id}`.includes(q) ||
      agent.mcpServers.some((s) => s.toLowerCase().includes(q))
    );
  });
}
