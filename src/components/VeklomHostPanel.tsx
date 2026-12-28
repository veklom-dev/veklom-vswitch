import React, { useEffect, useState, useCallback } from "react";
import {
  Server,
  RefreshCw,
  HardDrive,
  FileCheck2,
  BookOpen,
  Cpu,
  ExternalLink,
  Zap,
  CloudUpload,
  AlertTriangle,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { AmbientIntervention } from "./AmbientIntervention";

interface HostTelemetry {
  hostname: string;
  platform: string;
  arch: string;
  release: string;
  cpuCount: number;
  loadAvg: number[];
  totalMemMb: number;
  usedMemMb: number;
  memUsedPercent: number;
  processRssMb: number;
  hostUptimeSeconds: number;
  nodeVersion: string;
  boundPort: number;
  timestamp: string;
}

interface ServiceProbe {
  id: string;
  name: string;
  port: number;
  probeUrl: string;
  publicUrl?: string;
  notes?: string;
  status: "ONLINE" | "OFFLINE" | "TIMEOUT";
  httpStatus: number | null;
  latencyMs: number;
  error?: string;
  checkedAt: string;
}

interface SupervisorResponse {
  available: boolean;
  status: string;
  path: string;
  data: Record<string, unknown> | null;
  sha256: string | null;
  error?: string;
  checkedAt: string;
}

interface EvidenceProof {
  filename: string;
  fullPath: string;
  exists: boolean;
  sizeBytes: number;
  sha256: string | null;
  verdict: string | null;
  modifiedAt: string | null;
}

interface EvidenceResponse {
  evidenceDir: string;
  dirExists: boolean;
  proofs: EvidenceProof[];
  checkedAt: string;
}

interface SkillRecord {
  slug: string;
  name: string;
  description: string;
  filePath: string;
  sha256: string;
}

interface SkillsResponse {
  skillsDir: string;
  dirExists: boolean;
  skills: SkillRecord[];
  checkedAt: string;
}

export function VeklomHostPanel() {
  const [host, setHost] = useState<HostTelemetry | null>(null);
  const [services, setServices] = useState<ServiceProbe[]>([]);
  const [supervisor, setSupervisor] = useState<SupervisorResponse | null>(null);
  const [evidence, setEvidence] = useState<EvidenceResponse | null>(null);
  const [skillsData, setSkillsData] = useState<SkillsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [skiesFeedback, setSkiesFeedback] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, sRes, supRes, evRes, skRes] = await Promise.all([
        fetch("/api/veklom/host"),
        fetch("/api/veklom/services"),
        fetch("/api/veklom/supervisor"),
        fetch("/api/veklom/evidence"),
        fetch("/api/veklom/skills"),
      ]);
      if (hRes.ok) setHost(await hRes.json());
      if (sRes.ok) {
        const d = await sRes.json();
        setServices(d.services || []);
      }
      if (supRes.ok) setSupervisor(await supRes.json());
      if (evRes.ok) setEvidence(await evRes.json());
      if (skRes.ok) setSkillsData(await skRes.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const triggerSkiesAction = async (endpoint: "/api/veklom/skies/benchmark" | "/api/veklom/skies/sync", label: string) => {
    setSkiesFeedback(`Calling ${label} on 127.0.0.1:5000...`);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setSkiesFeedback(`${label} unreachable (${res.status}): ${data.message || data.error}`);
      } else {
        setSkiesFeedback(`${label} OK: ${JSON.stringify(data).slice(0, 140)}`);
      }
    } catch (err: unknown) {
      setSkiesFeedback(`${label} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const onlineCount = services.filter((s) => s.status === "ONLINE").length;
  const verifiedDiskCount = (evidence?.proofs ?? []).filter((p) => p.exists && p.sha256).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="noc-surface rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-widest text-cyan-400">
            ZERO-MOCK LOCAL HOST & SERVICE MESH
          </div>
          <h1 className="text-base font-semibold text-slate-100 mt-0.5">
            VEKLOM Live Services, Disk Evidence Proofs & Skills Registry
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Direct 800ms probes to local VEKLOM services, live OS telemetry, on-disk SHA-256 proof hashing, and Antigravity SKILL.md discovery.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={refreshAll}
          className="px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-mono font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Probing Host..." : "Re-Probe All (800ms)"}
        </button>
      </div>

      {/* Live Host OS Telemetry Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">HOST NODE</div>
          <div className="text-xs font-mono font-bold text-slate-100 mt-1 truncate">
            {host?.hostname ?? "loading..."}
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
            {host ? `${host.platform}/${host.arch}` : "--"}
          </div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">CPU / LOAD</div>
          <div className="text-sm font-mono font-bold text-cyan-400 mt-1 tabular-nums">
            {host ? `${host.cpuCount} Cores` : "--"}
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
            Load: {host ? host.loadAvg[0] : "--"}
          </div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">MEMORY USED</div>
          <div className="text-sm font-mono font-bold text-emerald-400 mt-1 tabular-nums">
            {host ? `${host.memUsedPercent}%` : "--"}
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
            {host ? `${host.usedMemMb} / ${host.totalMemMb} MB` : "--"}
          </div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">VEKLOM SERVICES</div>
          <div className="text-sm font-mono font-bold text-amber-400 mt-1 tabular-nums">
            {onlineCount} / {services.length || 9} Live
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5">800ms zero-mock probe</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">DISK PROOFS</div>
          <div className="text-sm font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {verifiedDiskCount} / {evidence?.proofs.length ?? 4} Hashed
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5">Real SHA-256 bytes</div>
        </div>

        <div className="noc-surface rounded-md p-3">
          <div className="text-[10px] font-mono uppercase text-slate-400">RUNTIME / PORT</div>
          <div className="text-sm font-mono font-bold text-cyan-400 mt-1 tabular-nums">
            :{host?.boundPort ?? 3000}
          </div>
          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
            Node {host?.nodeVersion ?? "--"}
          </div>
        </div>
      </div>

      {/* 9 Live Local VEKLOM Services */}
      <section className="noc-surface rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Server className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
              Live Local VEKLOM Service Probes (9 Endpoints · 800ms Timeout)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => triggerSkiesAction("/api/veklom/skies/benchmark", "Skies vGPU Benchmark")}
              className="px-2.5 py-1 rounded bg-[#06080b] border border-white/15 hover:border-cyan-500/60 text-[11px] font-mono text-slate-200 flex items-center gap-1 whitespace-nowrap"
            >
              <Zap className="w-3 h-3 text-amber-400" /> Skies vGPU Benchmark
            </button>
            <button
              type="button"
              onClick={() => triggerSkiesAction("/api/veklom/skies/sync", "Skies Cloud Sync")}
              className="px-2.5 py-1 rounded bg-[#06080b] border border-white/15 hover:border-emerald-500/60 text-[11px] font-mono text-slate-200 flex items-center gap-1 whitespace-nowrap"
            >
              <CloudUpload className="w-3 h-3 text-emerald-400" /> Skies Cloud Sync
            </button>
          </div>
        </div>

        {skiesFeedback && (
          <div className="bg-[#06080b] border border-amber-500/30 rounded px-3 py-2 text-[11px] font-mono text-amber-200">
            {skiesFeedback}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {services.map((svc) => (
            <div
              key={svc.id}
              data-testid={`veklom-service-${svc.id}`}
              className="bg-[#06080b] border border-white/10 rounded-md p-3 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    {svc.name} <span className="font-mono text-cyan-400">:{svc.port}</span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 flex items-center gap-1 ${
                    svc.status === "ONLINE"
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/35"
                      : "bg-red-500/15 text-red-300 border border-red-500/30"
                  }`}
                >
                  {svc.status === "ONLINE" ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <XCircle className="w-3 h-3" />
                  )}
                  {svc.status}
                </span>
              </div>

              <div className="text-[10px] font-mono text-slate-400 truncate">{svc.probeUrl}</div>

              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-white/5">
                <span className="tabular-nums">
                  {svc.latencyMs}ms {svc.httpStatus ? `· HTTP ${svc.httpStatus}` : svc.error ? `· ${svc.error}` : ""}
                </span>
                {svc.publicUrl && (
                  <a
                    href={svc.publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 hover:text-cyan-300 flex items-center gap-0.5 shrink-0"
                  >
                    Public <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Middle Split: Disk Evidence Proofs + Detached Supervisor Heartbeat & Fail-Closed AmbientIntervention */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Cryptographically Sealed Disk Evidence Proofs */}
        <section className="xl:col-span-7 noc-surface rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                On-Disk Evidence Proofs (Real SHA-256 Hashing)
              </h2>
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              {evidence?.dirExists ? "DISK MOUNTED" : "HOST PATH UNMOUNTED"}
            </span>
          </div>

          <div className="text-[10px] font-mono text-slate-500 break-all bg-[#06080b] border border-white/5 rounded px-2.5 py-1.5">
            DIR: {evidence?.evidenceDir ?? "C:\\Users\\veklom\\skiesbyveklom\\skies-by-veklom\\evidence"}
          </div>

          <div className="space-y-2">
            {(evidence?.proofs ?? []).map((p) => (
              <div
                key={p.filename}
                className="bg-[#06080b] border border-white/10 rounded p-2.5 space-y-1 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-100 font-semibold truncate">{p.filename}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${
                      p.exists
                        ? "bg-emerald-500/15 text-emerald-300"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {p.exists ? p.verdict || "HASHED" : "NOT_ON_THIS_HOST"}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  SHA-256: {p.sha256 ? p.sha256 : "Awaiting local host mount (zero mock hashes)"}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Right Column: Supervisor Heartbeat + Fail-Closed AmbientIntervention */}
        <div className="xl:col-span-5 space-y-4">
          <section className="noc-surface rounded-md p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-cyan-400" />
                <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                  Detached Supervisor Heartbeat
                </h2>
              </div>
              <span
                className={`text-[10px] font-mono font-semibold ${
                  supervisor?.available ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {supervisor?.status ?? "CHECKING"}
              </span>
            </div>

            <div className="text-[10px] font-mono text-slate-500 break-all bg-[#06080b] border border-white/5 rounded px-2.5 py-1.5">
              {supervisor?.path ?? "C:\\Users\\veklom\\skiesbyveklom\\skies-by-veklom\\logs\\supervisor-status.json"}
            </div>

            {supervisor?.available && supervisor.data ? (
              <pre className="bg-[#06080b] border border-emerald-500/25 rounded p-2.5 text-[10px] font-mono text-emerald-300 overflow-x-auto max-h-40 custom-scrollbar">
                {JSON.stringify(supervisor.data, null, 2)}
              </pre>
            ) : (
              <div className="bg-[#06080b] border border-white/10 rounded p-3 flex items-start gap-2 text-[11px] font-mono text-slate-400">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Supervisor heartbeat file not present on this runtime host. Automatically reads live status when run on your local Windows PC or when VEKLOM_SUPERVISOR_PATH is set.
                </span>
              </div>
            )}
          </section>

          {/* Mandatory Fail-Closed AmbientIntervention Component */}
          <AmbientIntervention />
        </div>
      </div>

      {/* Global Antigravity Skills Registry */}
      <section className="noc-surface rounded-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-cyan-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
              Global Antigravity Skills Registry ({skillsData?.skills.length ?? 0} Loaded)
            </h2>
          </div>
          <span className="text-[10px] font-mono text-slate-500">
            {skillsData?.skillsDir ?? "C:\\Users\\veklom\\.gemini\\config\\skills"}
          </span>
        </div>

        {(skillsData?.skills.length ?? 0) === 0 ? (
          <div className="bg-[#06080b] border border-white/10 rounded p-4 text-xs font-mono text-slate-400 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              0 SKILL.md files found at configured skills path on this host (zero mock skills injected). Point VEKLOM_SKILLS_DIR to your local skills directory to load all 17 skills live.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {skillsData!.skills.map((sk) => (
              <div
                key={sk.slug}
                className="bg-[#06080b] border border-white/10 rounded p-2.5 space-y-1 font-mono"
              >
                <div className="text-xs font-semibold text-cyan-300">{sk.name}</div>
                <div className="text-[11px] text-slate-400 line-clamp-2">{sk.description}</div>
                <div className="text-[9px] text-slate-500 truncate">SHA-256: {sk.sha256.slice(0, 16)}...</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
