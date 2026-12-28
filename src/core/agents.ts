// 30-Agent Autonomous Workforce Registry
// ACP (Agent Communication Protocol) + MCP (Model Context Protocol) orchestration

import { AgentDefinition, AgentDivision } from "../types";

export const THIRTY_AGENTS: AgentDefinition[] = [
  { id: 1, designation: "Gauge", division: "Product Operations", responsibility: "Evaluates raw product telemetry and user interaction signals from the gateway", mcpServers: ["telemetry", "analytics"], acpPeers: [2, 5, 13], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 2, designation: "Ledger", division: "Core Operations", responsibility: "Tracks transaction states and maintains operational system logs", mcpServers: ["database", "logging"], acpPeers: [1, 4, 13], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 3, designation: "Sentinel", division: "Security Engineering", responsibility: "Monitors infrastructure health and detects endpoint anomalies", mcpServers: ["monitoring", "alerting"], acpPeers: [6, 16, 27], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 4, designation: "Mirror", division: "Core Operations", responsibility: "Replicates data states for backup and redundancy validation", mcpServers: ["storage", "backup"], acpPeers: [2, 13], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 5, designation: "Pulse", division: "Product Operations", responsibility: "Analyzes real-time system performance and latency metrics", mcpServers: ["metrics", "dashboard"], acpPeers: [1, 13, 29], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 6, designation: "Sheriff", division: "Internal Governance", responsibility: "Enforces internal policy boundaries on general system tasks", mcpServers: ["policy_engine", "audit"], acpPeers: [3, 16, 30], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 7, designation: "Polish", division: "Outreach & Comms", responsibility: "Refines outbound communications for clarity and brand alignment", mcpServers: ["llm", "templates"], acpPeers: [8, 9, 10, 12], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 8, designation: "Glide", division: "Outreach & Comms", responsibility: "Optimizes user onboarding flows and removes friction points", mcpServers: ["analytics", "crm"], acpPeers: [7, 9, 12], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 9, designation: "Welcome", division: "Outreach & Comms", responsibility: "Manages initial account provisioning and automated greeting protocols", mcpServers: ["auth", "email"], acpPeers: [7, 8, 10], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 10, designation: "Herald", division: "Outreach & Comms", responsibility: "Distributes system-wide announcements and update notifications", mcpServers: ["email", "slack", "webhook"], acpPeers: [7, 9, 12], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 11, designation: "Harvest", division: "Knowledge Extraction", responsibility: "Extracts and structures data from unstructured documentation and web scraping", mcpServers: ["scraper", "parser", "vector_db"], acpPeers: [20, 21, 22], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 12, designation: "Scout", division: "Outreach & Comms", responsibility: "Identifies early-stage user engagement opportunities", mcpServers: ["analytics", "crm"], acpPeers: [7, 8, 10], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 13, designation: "Signal", division: "Core Operations", responsibility: "Processes foundational operational alerts and network notifications", mcpServers: ["alerting", "webhook"], acpPeers: [1, 2, 5], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 14, designation: "Mint", division: "Cryptographic Ops", responsibility: "Handles token generation and initial cryptographic asset creation", mcpServers: ["crypto", "wallet"], acpPeers: [26, 28], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 15, designation: "Oracle", division: "Predictive Governance", responsibility: "Provides high-level predictive analysis based on historical data", mcpServers: ["analytics", "ml_model"], acpPeers: [16, 20, 29], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 16, designation: "Arbiter", division: "Internal Governance", responsibility: "Acts as the primary decision node for routine policy conflicts", mcpServers: ["policy_engine", "arbiteros"], acpPeers: [6, 15, 30], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 17, designation: "Builder-Scout", division: "Code Engineering", responsibility: "Autonomously scans repositories for broken tools and software vulnerabilities", mcpServers: ["github", "code_analysis", "ast_parser"], acpPeers: [18, 19, 24], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 18, designation: "Builder-Forge", division: "Code Engineering", responsibility: "Generates code patches and repairs for identified software defects", mcpServers: ["sandbox", "llm", "git"], acpPeers: [17, 19, 24], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 19, designation: "Builder-Arbiter", division: "Code Engineering", responsibility: "Reviews generated code, executes tests, and approves pull requests", mcpServers: ["ci_cd", "testing", "github"], acpPeers: [17, 18, 25], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 20, designation: "Market-Forecaster", division: "Competitive Intel", responsibility: "Continuously monitors global markets and synthesizes competitive trend data", mcpServers: ["scraper", "analytics", "news_api"], acpPeers: [11, 21, 22, 15], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 21, designation: "Pricing-Analyzer", division: "Competitive Intel", responsibility: "Scrapes competitor pricing grids and recommends dynamic pricing adjustments", mcpServers: ["scraper", "analytics", "pricing_db"], acpPeers: [11, 20, 26], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 22, designation: "Trend-Scout", division: "Industry Research", responsibility: "Analyzes patents, academic journals, and sector movements to predict future shifts", mcpServers: ["scholar", "patent_db", "news_api"], acpPeers: [11, 20, 15], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 23, designation: "Vendor-Negotiator", division: "External Comms", responsibility: "Drafts emails, engages third-party vendors, and evaluates service contracts", mcpServers: ["email", "crm", "contract_db"], acpPeers: [7, 10, 26], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 24, designation: "Hybrid-Forge", division: "Experimental Ops", responsibility: "Merges disparate codebases and fixes broken open-source tools", mcpServers: ["sandbox", "git", "llm", "container"], acpPeers: [17, 18, 25], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 25, designation: "API-Cataloger", division: "Builder Ops", responsibility: "Automatically generates documentation and endpoint wrappers for internal catalogs", mcpServers: ["docs_gen", "api_gateway", "swagger"], acpPeers: [19, 24], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 26, designation: "Capital-Guard", division: "Financial FinOps", responsibility: "Monitors billing states and enforces hard token budget caps via operating reserves", mcpServers: ["billing", "wallet", "budget"], acpPeers: [14, 21, 23, 28], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 27, designation: "Access-Warden", division: "Compliance & Risk", responsibility: "Monitors MFA status, identity access, and privilege escalation", mcpServers: ["auth", "iam", "audit"], acpPeers: [3, 28, 30], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 28, designation: "Audit-Sealer", division: "Compliance & Risk", responsibility: "Packages decision frames and applies SHA-256 cryptographic hashes for non-repudiation", mcpServers: ["crypto", "ledger", "storage"], acpPeers: [14, 26, 27], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 29, designation: "Eval-Surgeon", division: "Product Analytics", responsibility: "Conducts deep hypothesis checks on product issues and user behavioral models", mcpServers: ["analytics", "ml_model", "experiment"], acpPeers: [5, 15, 30], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
  { id: 30, designation: "Council-Escalator", division: "Executive Governance", responsibility: "Halts workflows requiring human intervention and alerts organizational leadership", mcpServers: ["alerting", "email", "slack"], acpPeers: [6, 16, 27, 29], status: "idle", messageCount: 0, lastReset: new Date().toISOString() },
];

export function getAgent(id: number): AgentDefinition | undefined {
  return THIRTY_AGENTS.find((a) => a.id === id);
}

export function getAgentsByDivision(division: AgentDivision): AgentDefinition[] {
  return THIRTY_AGENTS.filter((a) => a.division === division);
}

export function getAgentPeers(id: number): AgentDefinition[] {
  const agent = getAgent(id);
  if (!agent) return [];
  return agent.acpPeers.map((peerId) => getAgent(peerId)).filter(Boolean) as AgentDefinition[];
}

export function activateAgent(id: number): void {
  const agent = THIRTY_AGENTS.find((a) => a.id === id);
  if (agent) {
    agent.status = "active";
    agent.messageCount = 0;
    agent.lastReset = new Date().toISOString();
  }
}

export function setAgentStatus(id: number, status: AgentDefinition["status"]): AgentDefinition | undefined {
  const agent = THIRTY_AGENTS.find((a) => a.id === id);
  if (agent) {
    agent.status = status;
  }
  return agent;
}

export function incrementMessage(id: number): boolean {
  const agent = THIRTY_AGENTS.find((a) => a.id === id);
  if (!agent) return false;
  agent.messageCount++;
  return agent.messageCount >= 20;
}

export function getDivisions(): AgentDivision[] {
  return [...new Set(THIRTY_AGENTS.map((a) => a.division))];
}
