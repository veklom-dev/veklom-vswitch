import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  RotateCcw,
  Zap,
  Globe,
  Wind,
  Gauge,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import type { QuantumTelemetry } from "../types";

interface EmissionPoint {
  year: number;
  value: number;
  label?: string;
}

interface RegionalEmitter {
  name: string;
  volume: number;
  percentage: number;
  perCapita: number;
}

interface BoundedMetrics {
  phi_ratio: number;
  carbon_intensity: number;
  utilization: number;
  water_risk: string;
}

const MITIGATION_PATHWAYS = [
  {
    id: "IMP-Ren",
    title: "Renewables Acceleration (IMP-Ren)",
    reduction: "-78% by 2040",
    summary: "Grid-first renewable shifting paired with SAIQ carbon-aware workload routing.",
  },
  {
    id: "IMP-LD",
    title: "Low Energy Demand (IMP-LD)",
    reduction: "-64% compute draw",
    summary: "Bounded phi-ratio (1.618) inference quantization and 24-hour memory eviction.",
  },
  {
    id: "IMP-Neg",
    title: "Net-Negative Drawdown (IMP-Neg)",
    reduction: "Net-Zero 2045",
    summary: "Direct air capture credits bound into enterprise AI FinOps ledger accounts.",
  },
  {
    id: "IMP-SP",
    title: "Shifting Pathways (IMP-SP)",
    reduction: "-52% water stress",
    summary: "Water-authority priority routing away from drought-constrained datacenters.",
  },
];

export function TelemetryClimatePanel() {
  const [samples, setSamples] = useState<
    { time: string; fidelity: number; leakage: number; zeno: number }[]
  >(() => {
    const now = Date.now();
    return [98.92, 99.04, 99.18, 98.97, 99.21, 99.14].map((fid, idx) => ({
      time: new Date(now - (6 - idx) * 3000).toISOString().slice(11, 19),
      fidelity: fid,
      leakage: 0.42,
      zeno: 720 + idx * 14,
    }));
  });
  const [latest, setLatest] = useState<QuantumTelemetry | null>(null);
  const [emissions, setEmissions] = useState<EmissionPoint[]>([]);
  const [regional, setRegional] = useState<RegionalEmitter[]>([]);
  const [bounded, setBounded] = useState<BoundedMetrics | null>(null);
  const [activePathway, setActivePathway] = useState(MITIGATION_PATHWAYS[0].id);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Live SSE Quantum Telemetry subscription
  useEffect(() => {
    const es = new EventSource("/api/telemetry/stream");
    es.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data) as QuantumTelemetry;
        setLatest(data);
        setSamples((prev) => {
          const next = [
            ...prev,
            {
              time: new Date(data.timestamp || Date.now()).toISOString().slice(11, 19),
              fidelity: Number(data.fidelity),
              leakage: Number(data.leakage_rate),
              zeno: Number(data.zeno_cycles),
            },
          ];
          return next.slice(-18);
        });
      } catch {
        // ignore malformed SSE chunks
      }
    };
    return () => es.close();
  }, []);

  // Climate & Bounded Scaling fetch
  useEffect(() => {
    Promise.all([
      fetch("/api/climate/emissions").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/climate/regional").then((r) => (r.ok ? r.json() : [])),
      fetch("/api/uacp/bounded").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([em, reg, bnd]) => {
        setEmissions(em);
        setRegional(reg);
        setBounded(bnd);
      })
      .catch(() => {});
  }, []);

  // Zeno Wavefunction Canvas (respects prefers-reduced-motion)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let phase = 0;

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(240, Math.floor(rect.width));
      const h = 88;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Center baseline
      ctx.strokeStyle = "rgba(148,163,184,0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Primary coherent wave
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const y =
          h / 2 +
          Math.sin(x * 0.04 + phase) * 20 +
          Math.sin(x * 0.095 + phase * 1.4) * 7;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "#06b6d4";
      ctx.lineWidth = 1.75;
      ctx.stroke();

      // Secondary Zeno measurement envelope
      ctx.beginPath();
      for (let x = 0; x < w; x++) {
        const y = h / 2 + Math.cos(x * 0.028 - phase * 0.8) * 14;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = "rgba(16,185,129,0.55)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (!reduceMotion) {
        phase += 0.035;
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleResetWavefunction = async () => {
    const res = await fetch("/api/telemetry/reset", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setActionMsg(data.message);
      setTimeout(() => setActionMsg(null), 3000);
    }
  };

  const handleStressTest = async () => {
    const res = await fetch("/api/system/stress-test", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setActionMsg(
        `${data.message} Peak: ${data.predicted_peak_cycles} cycles · Stability: ${(
          data.stability_index * 100
        ).toFixed(0)}%`
      );
      setTimeout(() => setActionMsg(null), 4000);
    }
  };

  const v1x = latest?.vibration_1x ?? 24.1;
  const v2x = latest?.vibration_2x ?? 15.8;
  const carpet = latest?.carpet_noise ?? 14.3;

  return (
    <div className="space-y-5">
      {/* Top Action Header */}
      <div className="noc-surface rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-100">
            Quantum Zeno Telemetry & Planetary Climate Intelligence
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Live SSE quantum coherence feed paired with ISO 10816 spectral harmonics, CO2 trajectories, and SAIQ bounded scaling.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetWavefunction}
            className="px-3 py-1.5 rounded bg-[#06080b] border border-white/15 hover:border-cyan-500/60 text-xs font-mono text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
            Reset Wavefunction
          </button>
          <button
            type="button"
            onClick={handleStressTest}
            className="px-3 py-1.5 rounded bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-xs font-mono text-amber-300 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            Run Stress Test
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="noc-surface rounded-md px-4 py-2.5 border-emerald-500/35 text-xs font-mono text-emerald-300">
          {actionMsg}
        </div>
      )}

      {/* Quantum Zeno Wavefunction + Fidelity Chart + Spectral Bars */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-7 noc-surface rounded-md p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                Live Zeno Wavefunction & Quantum Fidelity (SSE)
              </h2>
            </div>
            <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
              FIDELITY: {latest ? `${latest.fidelity.toFixed(2)}%` : "99.12%"}
            </span>
          </div>

          <div className="bg-[#06080b] border border-white/10 rounded p-2">
            <canvas
              ref={canvasRef}
              data-testid="zeno-waveform-canvas"
              className="w-full h-[88px] block"
            />
          </div>

          <div className="h-[200px] w-full bg-[#06080b] border border-white/10 rounded p-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={samples}>
                <defs>
                  <linearGradient id="fidGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis domain={[96, 100]} stroke="#64748b" tick={{ fontSize: 10 }} width={38} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b0f14",
                    borderColor: "rgba(255,255,255,0.12)",
                    fontSize: "11px",
                    fontFamily: "JetBrains Mono, monospace",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="fidelity"
                  stroke="#06b6d4"
                  fill="url(#fidGrad)"
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* FFT Spectral Analysis + Optimal Bounded Scaling */}
        <section className="xl:col-span-5 space-y-4">
          <div className="noc-surface rounded-md p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Gauge className="w-4 h-4 text-amber-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                FFT Spectral Analysis (ISO 10816)
              </h2>
            </div>

            <div className="space-y-3 bg-[#06080b] border border-white/10 rounded p-3 font-mono text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">1x RPM Harmonic (Unbalance)</span>
                  <span className="text-cyan-400 tabular-nums">{v1x} dB</span>
                </div>
                <div className="h-2 bg-white/5 rounded overflow-hidden">
                  <div
                    className="h-full bg-cyan-500 transition-all"
                    style={{ width: `${Math.min(100, v1x * 3)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">2x RPM Harmonic (Misalignment)</span>
                  <span className="text-amber-400 tabular-nums">{v2x} dB</span>
                </div>
                <div className="h-2 bg-white/5 rounded overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${Math.min(100, v2x * 3.5)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-400">Carpet Noise Floor</span>
                  <span className="text-emerald-400 tabular-nums">{carpet} dB</span>
                </div>
                <div className="h-2 bg-white/5 rounded overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, carpet * 3.5)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="noc-surface rounded-md p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Wind className="w-4 h-4 text-emerald-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                Optimal Bounded Scaling (φ Ratio)
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5 font-mono text-xs">
              <div className="bg-[#06080b] border border-white/10 rounded p-2.5">
                <div className="text-[10px] text-slate-500">PHI RATIO</div>
                <div className="text-lg font-bold text-cyan-400 tabular-nums">
                  {bounded?.phi_ratio ?? 1.618}φ
                </div>
              </div>
              <div className="bg-[#06080b] border border-white/10 rounded p-2.5">
                <div className="text-[10px] text-slate-500">UTILIZATION</div>
                <div className="text-lg font-bold text-emerald-400 tabular-nums">
                  {Math.round((bounded?.utilization ?? 0.88) * 100)}%
                </div>
              </div>
              <div className="bg-[#06080b] border border-white/10 rounded p-2.5">
                <div className="text-[10px] text-slate-500">CARBON INTENSITY</div>
                <div className="text-base font-bold text-amber-400 tabular-nums">
                  {bounded?.carbon_intensity ?? 0.24} kg/kWh
                </div>
              </div>
              <div className="bg-[#06080b] border border-white/10 rounded p-2.5">
                <div className="text-[10px] text-slate-500">WATER RISK</div>
                <div className="text-base font-bold text-emerald-400 uppercase">
                  {bounded?.water_risk ?? "LOW"}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Climate CO2 Trajectory + Regional Emitters + Mitigation Pathways */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-teal-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
              Global CO2 Emissions Trajectory (GtCO2 / yr)
            </h2>
          </div>

          <div className="h-[220px] w-full bg-[#06080b] border border-white/10 rounded p-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={emissions}>
                <defs>
                  <linearGradient id="co2Grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                <XAxis dataKey="year" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} width={36} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b0f14",
                    borderColor: "rgba(255,255,255,0.12)",
                    fontSize: "11px",
                    fontFamily: "JetBrains Mono, monospace",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="#f59e0b"
                  fill="url(#co2Grad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-6 noc-surface rounded-md p-4 space-y-3">
          <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
            Regional Emitter Density (MtCO2e)
          </h2>
          <div className="space-y-2.5 bg-[#06080b] border border-white/10 rounded p-3 font-mono text-xs">
            {regional.map((r) => (
              <div key={r.name} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-200">{r.name}</span>
                  <span className="text-slate-400 tabular-nums">
                    {r.volume.toLocaleString()} Mt ({r.percentage}%) · {r.perCapita} t/cap
                  </span>
                </div>
                <div className="h-1.5 bg-white/5 rounded overflow-hidden">
                  <div
                    className="h-full bg-teal-400"
                    style={{ width: `${Math.min(100, r.percentage * 3)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Illustrative Mitigation Pathways */}
      <section className="noc-surface rounded-md p-4 space-y-3">
        <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
          Illustrative Mitigation Pathways (IPCC AR6 + SAIQ Routing)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {MITIGATION_PATHWAYS.map((p) => {
            const active = activePathway === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePathway(p.id)}
                className={`text-left rounded-md p-3 border transition-colors ${
                  active
                    ? "bg-cyan-500/10 border-cyan-500/50"
                    : "bg-[#06080b] border-white/10 hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold text-cyan-400">{p.id}</span>
                  <span className="text-[10px] font-mono text-emerald-400">{p.reduction}</span>
                </div>
                <div className="text-xs font-semibold text-slate-100 mt-1">{p.title}</div>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{p.summary}</p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
