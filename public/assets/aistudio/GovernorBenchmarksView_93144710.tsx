import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Play, Zap } from 'lucide-react';
import type { KernelDispatchRequest } from '../engine/contracts';
import { apiRequest, type FabricStateResponse } from '../lib/api';

interface GovernorBenchmarksViewProps {
  fabric: FabricStateResponse;
  token: string | null;
  onRefresh: () => Promise<void>;
}

const PRESET_WORKLOADS: Array<{
  label: string;
  workloadClass: KernelDispatchRequest['workloadClass'];
  payloadBytes: number;
  ai: number;
  precision: KernelDispatchRequest['precision'];
  deadlineUs: number;
  requiresFixedFunctionGraphics?: boolean;
  requiresExactFp64?: boolean;
}> = [
  { label: 'Network Packet + AES-GCM (32 KB)', workloadClass: 'NETWORK_PACKET_AES', payloadBytes: 32 * 1024, ai: 8, precision: 'FP32', deadlineUs: 40 },
  { label: 'Real-Time 6G SDR / OTFS (64 KB)', workloadClass: 'REALTIME_DSP_SDR', payloadBytes: 64 * 1024, ai: 16, precision: 'FP32', deadlineUs: 50 },
  { label: 'VirtualDB SQL Overlay (256 KB)', workloadClass: 'VIRTUALDB_SQL_OVERLAY', payloadBytes: 256 * 1024, ai: 8, precision: 'FP64', deadlineUs: 80, requiresExactFp64: true },
  { label: 'Ray Tracing / Volume ISPC (2 MB)', workloadClass: 'RAY_TRACING_VOLUME', payloadBytes: 2 * 1024 * 1024, ai: 24, precision: 'FP32', deadlineUs: 250 },
  { label: 'Financial Monte Carlo (8 MB)', workloadClass: 'FINANCIAL_MONTE_CARLO', payloadBytes: 8 * 1024 * 1024, ai: 48, precision: 'FP64', deadlineUs: 1400 },
  { label: '3D Rasterization Fixed-Func (16 MB)', workloadClass: 'RASTER_3D_FIXED_FUNC', payloadBytes: 16 * 1024 * 1024, ai: 16, precision: 'FP32', deadlineUs: 1600, requiresFixedFunctionGraphics: true },
  { label: 'FA4 Attention Prefill (4 MB UE5M3)', workloadClass: 'ATTENTION_PREFILL_FA4', payloadBytes: 4 * 1024 * 1024, ai: 128, precision: 'FP4_UE5M3', deadlineUs: 1800 },
  { label: 'MoE Skewed Layer (Weave+MegaFlux)', workloadClass: 'MOE_SKEWED_LAYER', payloadBytes: 12 * 1024 * 1024, ai: 128, precision: 'BF16', deadlineUs: 2200 },
];

export const GovernorBenchmarksView: React.FC<GovernorBenchmarksViewProps> = ({
  fabric,
  token,
  onRefresh,
}) => {
  const [selectedPresetIdx, setSelectedPresetIdx] = useState(4); // Financial Monte Carlo 8 MB default
  const [mutatesState, setMutatesState] = useState(false);
  const [trustedOrigin, setTrustedOrigin] = useState(true);
  const [chipletNuma, setChipletNuma] = useState(fabric.switchboard.chipletNumaPenalty);
  const [dispatching, setDispatching] = useState(false);
  const [lastResult, setLastResult] = useState<{
    decision: {
      lane: string;
      target: string;
      estimatedLatencyUs: number;
      effectiveTflops: number;
      reasonCode: string;
      sloMet: boolean;
    };
    execution?: {
      spmdGangWidth: number;
      activeLanes: number;
      executedOps: number;
      wallTimeUs: number;
      achievedGflops: number;
      arefSlotBytes: number;
      outputDigestHex: string;
      causalForksEvaluated: number;
      primaryMetricLabel: string;
      primaryMetricValue: string;
    };
    autoRsiTriggered: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chartTab, setChartTab] = useState<'crossover' | 'workloads' | 'tdp' | 'unified'>('crossover');

  const preset = PRESET_WORKLOADS[selectedPresetIdx];

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setDispatching(true);
    setError(null);
    try {
      const res = await apiRequest<{
        decision: {
          lane: string;
          target: string;
          estimatedLatencyUs: number;
          effectiveTflops: number;
          reasonCode: string;
          sloMet: boolean;
        };
        execution?: {
          spmdGangWidth: number;
          activeLanes: number;
          executedOps: number;
          wallTimeUs: number;
          achievedGflops: number;
          arefSlotBytes: number;
          outputDigestHex: string;
          causalForksEvaluated: number;
          primaryMetricLabel: string;
          primaryMetricValue: string;
        };
        autoRsiAction: unknown;
      }>(
        '/api/v1/dispatch',
        {
          method: 'POST',
          body: JSON.stringify({
            kernelId: `${preset.workloadClass.toLowerCase()}-${Date.now().toString().slice(-4)}`,
            workloadClass: preset.workloadClass,
            payloadBytes: preset.payloadBytes,
            arithmeticIntensity: preset.ai,
            precision: preset.precision,
            deadlineUs: preset.deadlineUs,
            requiresFixedFunctionGraphics: preset.requiresFixedFunctionGraphics,
            requiresExactFp64: preset.requiresExactFp64,
            mutatesState,
            trustedOrigin,
            chipletNumaEnabled: chipletNuma,
          }),
        },
        token
      );
      setLastResult({
        decision: res.decision,
        execution: res.execution,
        autoRsiTriggered: Boolean(res.autoRsiAction),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-6">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Layer 3 Abstraction-Boundary Accountant · Two-Lane Dispatch · Chiplet NUMA Absorption
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Governor Routing & Hardware Benchmarks
        </h1>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Multi-Tenant SLO</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {fabric.governorSummary.sloAttainmentPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Target &ge; 95.0% · {fabric.governorSummary.totalDispatches} dispatches
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Fast Lane Launch</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {fabric.twillMetrics.baseLaunchUs} µs
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            vs. 1,200 µs discrete PCIe tax
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Effective SIMD / SR-IOV</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {fabric.twillMetrics.effectiveCpuTflops} / {fabric.twillMetrics.effectiveGpuTflops} TF
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {fabric.twillMetrics.memoryBandwidthGBs} GB/s L3 CAT bus
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Weave SM Active</p>
          <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {fabric.weaveSample.activeSmUtilizationPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {fabric.weaveSample.optimalCommSms} comm / {fabric.weaveSample.computeSms} comp SMs
          </p>
        </div>
      </div>

      {/* Live Kernel Dispatcher */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Live Plug-In Kernel Dispatcher (<span className="font-mono text-sm">/api/v1/dispatch</span>)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Executes real two-lane routing, Tawa aref&lt;T&gt; ring handoff, virtualdb delta staging, and RSI auto-monitoring.
            </p>
          </div>
        </div>

        <form onSubmit={handleDispatch} className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="workload-select" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              System Workload Profile
            </label>
            <select
              id="workload-select"
              value={selectedPresetIdx}
              onChange={(e) => setSelectedPresetIdx(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
            >
              {PRESET_WORKLOADS.map((w, idx) => (
                <option key={w.workloadClass} value={idx}>
                  {w.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-5 flex flex-wrap items-center gap-4 pb-2 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mutatesState}
                onChange={(e) => setMutatesState(e.target.checked)}
                className="rounded border-slate-300"
              />
              Mutates State (Attested WAL)
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={trustedOrigin}
                onChange={(e) => setTrustedOrigin(e.target.checked)}
                className="rounded border-slate-300"
              />
              Trusted Origin
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={chipletNuma}
                onChange={(e) => setChipletNuma(e.target.checked)}
                className="rounded border-slate-300"
              />
              Chiplet NUMA (+180 µs)
            </label>
          </div>

          <div className="lg:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={dispatching}
              className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {dispatching ? 'Routing…' : 'Dispatch Kernel'}
            </button>
          </div>
        </form>

        {error && (
          <p className="mt-4 text-xs text-red-600 dark:text-red-400" role="alert">
            {error}
          </p>
        )}

        {lastResult && (
          <div className="mt-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2.5 text-xs font-mono">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-slate-500">Decision:</span>{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">{lastResult.decision.target}</span>
                <span className="mx-2 text-slate-400">·</span>
                <span className="text-sky-700 dark:text-sky-400">{lastResult.decision.lane}</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <span>Model Latency: {lastResult.decision.estimatedLatencyUs} µs</span>
                <span>Reason: {lastResult.decision.reasonCode}</span>
                <span className={lastResult.decision.sloMet ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'}>
                  {lastResult.decision.sloMet ? 'SLO PASS' : 'SLO MISS'}
                </span>
                {lastResult.autoRsiTriggered && (
                  <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                    <Zap className="h-3.5 w-3.5" /> RSI Auto-Retuned
                  </span>
                )}
              </div>
            </div>

            {lastResult.execution && (
              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                <div>
                  <span className="text-slate-500">{lastResult.execution.primaryMetricLabel}:</span>{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {lastResult.execution.primaryMetricValue}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span>cappoEngine {lastResult.execution.activeLanes}/{lastResult.execution.spmdGangWidth} lanes</span>
                  <span>Wall: {lastResult.execution.wallTimeUs} µs</span>
                  <span>aref: {lastResult.execution.arefSlotBytes} B</span>
                  <span>Digest #{lastResult.execution.outputDigestHex.slice(0, 12)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Verified Multi-Chart Benchmark Explorer */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Verified V3+V4 Architecture Benchmark Suite
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live crossover curve recalculates dynamically when siliconEngine.ts parameters are retuned by RSI.
            </p>
          </div>

          <div
            role="tablist"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-950 p-1 border border-slate-200 dark:border-slate-800"
          >
            {(
              [
                { id: 'crossover', label: 'Latency Crossover' },
                { id: 'workloads', label: '6 Non-AI Workloads' },
                { id: 'tdp', label: 'TDP & SLO Scaling' },
                { id: 'unified', label: 'V3 -> V4 Speedup' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={chartTab === tab.id}
                onClick={() => setChartTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartTab === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-[340px] w-full">
          {chartTab === 'crossover' && (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={fabric.crossoverCurve} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                <XAxis dataKey="payloadLabel" tick={{ fontSize: 11 }} />
                <YAxis
                  scale="log"
                  domain={[10, 20000]}
                  width={68}
                  tick={{ fontSize: 11 }}
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(0)}ms` : `${v}µs`)}
                />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="cpuBalancedUs" name="V3 CPU SIMD (32 FLOP/B)" stroke="#0284C7" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="cpuDenseUs" name="V3 CPU SIMD (128 FLOP/B)" stroke="#38BDF8" strokeDasharray="5 5" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="gpuOffloadUs" name="SR-IOV HW Offload (Mono)" stroke="#64748B" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="gpuChipletNumaUs" name="SR-IOV + Chiplet NUMA" stroke="#D97706" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}

          {chartTab === 'workloads' && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fabric.benchmarks.multiWorkload} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                <XAxis dataKey="workload" tick={{ fontSize: 11 }} interval={0} angle={-10} textAnchor="end" height={56} />
                <YAxis tick={{ fontSize: 11 }} unit=" µs" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="discreteGpuUs" name="Discrete GPU (GTX 1650M)" fill="#94A3B8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="v1OriginalUs" name="V1 Original SW" fill="#D97706" radius={[3, 3, 0, 0]} />
                <Bar dataKey="v3MonolithicUs" name="V3 Adaptive (Monolithic)" fill="#0284C7" radius={[3, 3, 0, 0]} />
                <Bar dataKey="v3ChipletNumaUs" name="V3 + Chiplet NUMA" fill="#16A34A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}

          {chartTab === 'tdp' && (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={fabric.benchmarks.tdpWarpScaling} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                <XAxis dataKey="warps" tick={{ fontSize: 11 }} label={{ value: 'Concurrent Virtual Warps', position: 'insideBottom', offset: -2, fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} unit=" TF" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="v1" name="V1 Original (Thermal Throttle)" stroke="#D97706" strokeWidth={2} />
                <Line type="monotone" dataKey="v2" name="V2 Physics Hybrid" stroke="#0284C7" strokeWidth={2} />
                <Line type="monotone" dataKey="v3" name="V3 Adaptive Hetero (4.9x)" stroke="#16A34A" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          )}

          {chartTab === 'unified' && (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fabric.benchmarks.unifiedV3V4} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.18} />
                <XAxis dataKey="workload" tick={{ fontSize: 11 }} interval={0} angle={-10} textAnchor="end" height={58} />
                <YAxis tick={{ fontSize: 11 }} unit="x" />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="prevUnifiedSpeedup" name="Prev. Unified" fill="#94A3B8" radius={[3, 3, 0, 0]} />
                <Bar dataKey="ultimateUnifiedSpeedup" name="Ultimate Unified (Today)" fill="#0284C7" radius={[3, 3, 0, 0]} />
                <Bar dataKey="fullV4Speedup" name="Full V4 (Beyond-CMOS)" fill="#16A34A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Concrete Data Table of the 6 Non-AI Workloads */}
        <div className="overflow-x-auto border-t border-slate-200 dark:border-slate-800 pt-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">System Workload</th>
                <th className="py-2.5 px-3 font-medium text-right">Discrete GPU</th>
                <th className="py-2.5 px-3 font-medium text-right">V3 Mono</th>
                <th className="py-2.5 px-3 font-medium text-right">V3 + Chiplet</th>
                <th className="py-2.5 pl-4 font-medium">Governor Routing Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {fabric.benchmarks.multiWorkload.map((row) => (
                <tr key={row.workload} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4">
                    <span className="font-medium text-slate-900 dark:text-slate-100">{row.workload}</span>
                    <span className="ml-2 text-slate-500 dark:text-slate-400">{row.payloadLabel}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {row.discreteGpuUs.toLocaleString()} µs
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-sky-700 dark:text-sky-400">
                    {row.v3MonolithicUs.toLocaleString()} µs
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                    {row.v3ChipletNumaUs.toLocaleString()} µs
                  </td>
                  <td className="py-2.5 pl-4 text-slate-700 dark:text-slate-300">{row.routingDecision}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
