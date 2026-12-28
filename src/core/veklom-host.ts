import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";

export interface VeklomServiceDefinition {
  id: string;
  name: string;
  port: number;
  probeUrl: string;
  publicUrl?: string;
  notes?: string;
}

export interface VeklomServiceProbeResult extends VeklomServiceDefinition {
  status: "ONLINE" | "OFFLINE" | "TIMEOUT";
  httpStatus: number | null;
  latencyMs: number;
  error?: string;
  checkedAt: string;
}

export interface DiskEvidenceItem {
  filename: string;
  fullPath: string;
  exists: boolean;
  sizeBytes: number;
  sha256: string | null;
  verdict: string | null;
  modifiedAt: string | null;
}

export interface InstalledSkillRecord {
  slug: string;
  name: string;
  description: string;
  filePath: string;
  sha256: string;
}

export const VEKLOM_SERVICES: VeklomServiceDefinition[] = [
  {
    id: "skies",
    name: "Skies by Veklom",
    port: 5000,
    probeUrl: "http://127.0.0.1:5000/api/ready",
    publicUrl: "https://veklom.com",
    notes: "POST /v1/vgpu/benchmark | POST /v1/cloud/sync/push",
  },
  {
    id: "kinetic3d",
    name: "Kinetic 3D v1.1.0",
    port: 6000,
    probeUrl: "http://127.0.0.1:6000/",
    publicUrl: "https://preview.veklom.com",
  },
  {
    id: "raftslab",
    name: "RaftSlab",
    port: 8100,
    probeUrl: "http://127.0.0.1:8100/",
    publicUrl: "https://command.veklom.com",
  },
  {
    id: "browser-agent",
    name: "veklom-browser-agent",
    port: 47821,
    probeUrl: "http://127.0.0.1:47821/health",
    notes: "CLI/MCP: C:\\Users\\veklom\\.gemini\\antigravity\\scratch\\veklom-browser-agent\\bridge\\bin\\vbridge.mjs",
  },
  {
    id: "vchip-sentinel",
    name: "V-Chip Sentinel",
    port: 8200,
    probeUrl: "http://127.0.0.1:8200/api/v1/health",
  },
  {
    id: "vektor",
    name: "Vektor v1.0.0",
    port: 4317,
    probeUrl: "http://127.0.0.1:4317/api/health",
  },
  {
    id: "strata-os",
    name: "STRATA OS v4.0.0",
    port: 9000,
    probeUrl: "http://127.0.0.1:9000/api/health",
  },
  {
    id: "activecore",
    name: "Veklom ActiveCore",
    port: 9500,
    probeUrl: "http://127.0.0.1:9500/api/v3/ai/config",
  },
  {
    id: "diode-os",
    name: "VKLM Diode OS",
    port: 3145,
    probeUrl: "http://127.0.0.1:3145/api/v4/health",
  },
  {
    id: "vgpu-fabric-os",
    name: "vGPU Fabric OS",
    port: 8300,
    probeUrl: "http://127.0.0.1:8300/api/health",
    notes: "Raft Slab compute/memory spine (locked :8300)",
  },
  {
    id: "veklom-nexus",
    name: "Veklom Nexus (x402)",
    port: 4020,
    probeUrl: "http://127.0.0.1:4020/api/health",
    publicUrl: "https://nexus.veklom.com",
  },
  {
    id: "triad",
    name: "TRIAD Spatial Engine",
    port: 7000,
    probeUrl: "http://127.0.0.1:7000/landing",
    publicUrl: "https://triad.veklom.com",
  },
  {
    id: "capability-os",
    name: "CapabilityOS RC1",
    port: 3002,
    probeUrl: "http://127.0.0.1:3002/",
    publicUrl: "https://os.veklom.com",
  },
  {
    id: "ollama",
    name: "Ollama Local LLM",
    port: 11434,
    probeUrl: "http://127.0.0.1:11434/api/tags",
  },
];

export const EXPECTED_EVIDENCE_FILES = [
  "wsl2_partner_dress_rehearsal.json",
  "assertion_records_16pt.json",
  "microvm_cell_hardening_proof.json",
  "falsification_limits_matrix_report.json",
];

export function getHostPaths() {
  return {
    supervisorPath:
      process.env.VEKLOM_SUPERVISOR_PATH ||
      "C:\\Users\\veklom\\skiesbyveklom\\skies-by-veklom\\logs\\supervisor-status.json",
    evidenceDir:
      process.env.VEKLOM_EVIDENCE_DIR ||
      "C:\\Users\\veklom\\skiesbyveklom\\skies-by-veklom\\evidence",
    skillsDir:
      process.env.VEKLOM_SKILLS_DIR ||
      "C:\\Users\\veklom\\.gemini\\config\\skills",
  };
}

export function getLiveHostTelemetry() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const mem = process.memoryUsage();
  return {
    hostname: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    cpuCount: os.cpus().length,
    loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
    totalMemMb: Math.round(totalMem / (1024 * 1024)),
    usedMemMb: Math.round(usedMem / (1024 * 1024)),
    memUsedPercent: Number(((usedMem / totalMem) * 100).toFixed(1)),
    processRssMb: Math.round(mem.rss / (1024 * 1024)),
    hostUptimeSeconds: Math.floor(os.uptime()),
    nodeVersion: process.version,
    boundPort: Number(process.env.PORT || (process.env.VEKLOM_LOCAL_MODE === "true" ? 4400 : 3000)),
    timestamp: new Date().toISOString(),
  };
}

export async function probeVeklomService(
  service: VeklomServiceDefinition,
  timeoutMs = 800
): Promise<VeklomServiceProbeResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const checkedAt = new Date().toISOString();

  try {
    const res = await fetch(service.probeUrl, {
      method: "GET",
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    return {
      ...service,
      status: res.ok ? "ONLINE" : "OFFLINE",
      httpStatus: res.status,
      latencyMs,
      error: res.ok ? undefined : `HTTP_${res.status}`,
      checkedAt,
    };
  } catch (err: unknown) {
    const latencyMs = Date.now() - start;
    const isAbort = err instanceof Error && err.name === "AbortError";
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ...service,
      status: isAbort ? "TIMEOUT" : "OFFLINE",
      httpStatus: null,
      latencyMs,
      error: isAbort ? `TIMEOUT_${timeoutMs}MS` : msg.slice(0, 120),
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeAllVeklomServices(): Promise<VeklomServiceProbeResult[]> {
  return Promise.all(VEKLOM_SERVICES.map((svc) => probeVeklomService(svc, 800)));
}

export function readSupervisorStatus() {
  const { supervisorPath } = getHostPaths();
  if (!fs.existsSync(supervisorPath)) {
    return {
      available: false,
      status: "NOT_FOUND_ON_HOST" as const,
      path: supervisorPath,
      data: null,
      sha256: null,
      checkedAt: new Date().toISOString(),
    };
  }
  try {
    const raw = fs.readFileSync(supervisorPath);
    const sha256 = crypto.createHash("sha256").update(raw).digest("hex");
    const parsed = JSON.parse(raw.toString("utf-8"));
    return {
      available: true,
      status: "LOADED_FROM_DISK" as const,
      path: supervisorPath,
      data: parsed,
      sha256,
      checkedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    return {
      available: false,
      status: "READ_ERROR" as const,
      path: supervisorPath,
      error: err instanceof Error ? err.message : String(err),
      data: null,
      sha256: null,
      checkedAt: new Date().toISOString(),
    };
  }
}

export function readDiskEvidenceProofs(): {
  evidenceDir: string;
  dirExists: boolean;
  proofs: DiskEvidenceItem[];
  checkedAt: string;
} {
  const { evidenceDir } = getHostPaths();
  const dirExists = fs.existsSync(evidenceDir);
  const filenames = new Set<string>(EXPECTED_EVIDENCE_FILES);

  if (dirExists) {
    try {
      for (const entry of fs.readdirSync(evidenceDir)) {
        if (entry.endsWith(".json")) filenames.add(entry);
      }
    } catch {
      // keep expected list if unreadable
    }
  }

  const proofs: DiskEvidenceItem[] = Array.from(filenames).map((filename) => {
    const fullPath = path.join(evidenceDir, filename);
    if (!fs.existsSync(fullPath)) {
      return {
        filename,
        fullPath,
        exists: false,
        sizeBytes: 0,
        sha256: null,
        verdict: null,
        modifiedAt: null,
      };
    }
    try {
      const stat = fs.statSync(fullPath);
      const buf = fs.readFileSync(fullPath);
      const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
      let verdict: string | null = null;
      try {
        const parsed = JSON.parse(buf.toString("utf-8")) as Record<string, unknown>;
        const rawVerdict = parsed.verdict ?? parsed.VERDICT ?? parsed.status ?? parsed.result;
        if (typeof rawVerdict === "string") verdict = rawVerdict;
      } catch {
        verdict = "NON_JSON";
      }
      return {
        filename,
        fullPath,
        exists: true,
        sizeBytes: stat.size,
        sha256,
        verdict,
        modifiedAt: stat.mtime.toISOString(),
      };
    } catch {
      return {
        filename,
        fullPath,
        exists: false,
        sizeBytes: 0,
        sha256: null,
        verdict: "READ_ERROR",
        modifiedAt: null,
      };
    }
  });

  return {
    evidenceDir,
    dirExists,
    proofs,
    checkedAt: new Date().toISOString(),
  };
}

function parseSkillFrontmatter(content: string, fallbackSlug: string): { name: string; description: string } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { name: fallbackSlug, description: "Installed SKILL.md module" };
  const fm = match[1];
  const nameMatch = fm.match(/^name:\s*(.+)$/m);
  const descMatch = fm.match(/^description:\s*(.+)$/m);
  return {
    name: nameMatch ? nameMatch[1].trim().replace(/^["']|["']$/g, "") : fallbackSlug,
    description: descMatch ? descMatch[1].trim().replace(/^["']|["']$/g, "") : "Installed SKILL.md module",
  };
}

export function scanInstalledSkills(): {
  skillsDir: string;
  dirExists: boolean;
  skills: InstalledSkillRecord[];
  checkedAt: string;
} {
  const { skillsDir } = getHostPaths();
  const dirExists = fs.existsSync(skillsDir);
  const skills: InstalledSkillRecord[] = [];

  if (dirExists) {
    try {
      const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const skillFile = path.join(skillsDir, entry.name, "SKILL.md");
        if (!fs.existsSync(skillFile)) continue;
        const buf = fs.readFileSync(skillFile);
        const content = buf.toString("utf-8");
        const { name, description } = parseSkillFrontmatter(content, entry.name);
        const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
        skills.push({
          slug: entry.name,
          name,
          description,
          filePath: skillFile,
          sha256,
        });
      }
    } catch {
      // return whatever could be read
    }
  }

  return {
    skillsDir,
    dirExists,
    skills,
    checkedAt: new Date().toISOString(),
  };
}
