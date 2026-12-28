import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Globe,
  RotateCcw,
  Search,
  Sliders,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { apiRequest, type FabricStateResponse } from '../lib/api';
import type { RsiTuningProposal } from '../engine/contracts';

interface RsiDeepResearchViewProps {
  fabric: FabricStateResponse;
  token: string | null;
  onRefresh: () => Promise<void>;
}

interface DeepResearchStatus {
  interactionId: string;
  status: string;
  stepCount: number;
  thoughts: string[];
  searchQueries: string[];
  report: string;
  error: unknown;
}

interface GroundedSearchResult {
  model: string;
  text: string;
  sources: Array<{ title: string; uri: string }>;
}

export const RsiDeepResearchView: React.FC<RsiDeepResearchViewProps> = ({
  fabric,
  token,
  onRefresh,
}) => {
  const { compilerParams, twillMetrics, falsification, sollyaProbe, ue5m3Probe, rsi, governorSummary } =
    fabric;

  const [useCarbonThinking, setUseCarbonThinking] = useState(false);
  const [busyRsi, setBusyRsi] = useState<string | null>(null);
  const [rsiFeedback, setRsiFeedback] = useState<{ kind: 'info' | 'warning' | 'error'; text: string } | null>(
    null
  );

  // Auto-RSI Threshold controls
  const [sloTargetPct, setSloTargetPct] = useState(rsi.config.sloTargetPct);
  const [sfuStallThresholdPct, setSfuStallThresholdPct] = useState(rsi.config.sfuStallThresholdPct);
  const [thermalFloorTriggerPct, setThermalFloorTriggerPct] = useState(rsi.config.thermalFloorTriggerPct);

  // Autonomous Deep Research (deep-research-preview-04-2026)
  const [researchTopic, setResearchTopic] = useState(
    'Compare Intel Xe SR-IOV mediated virtualization, Tawa cyclic async pipelining, and Sollya FMA minimax 2^x SFU bypass for sub-millisecond heterogeneous VGPU runtimes.'
  );
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchState, setResearchState] = useState<DeepResearchStatus | null>(null);
  const [researchError, setResearchError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Google Search Grounding (gemini-4-hydrogen + googleSearch)
  const [searchQuery, setSearchQuery] = useState(
    'Latest Intel CAT L3 cache allocation technology and ACSC ISM 2026 cryptographic audit controls'
  );
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchResult, setSearchResult] = useState<GroundedSearchResult | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
      }
    };
  }, []);

  const handleToggleAutoRsi = async () => {
    setBusyRsi('config');
    setRsiFeedback(null);
    try {
      await apiRequest(
        '/api/rsi/config',
        {
          method: 'POST',
          body: JSON.stringify({
            enabled: !rsi.config.enabled,
            sloTargetPct,
            sfuStallThresholdPct,
            thermalFloorTriggerPct,
          }),
        },
        token
      );
      await onRefresh();
    } catch (err) {
      setRsiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update RSI policy.',
      });
    } finally {
      setBusyRsi(null);
    }
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyRsi('thresholds');
    setRsiFeedback(null);
    try {
      await apiRequest(
        '/api/rsi/config',
        {
          method: 'POST',
          body: JSON.stringify({
            enabled: rsi.config.enabled,
            sloTargetPct,
            sfuStallThresholdPct,
            thermalFloorTriggerPct,
          }),
        },
        token
      );
      await onRefresh();
      setRsiFeedback({ kind: 'info', text: 'Updated RSI autonomous telemetry trigger thresholds.' });
    } catch (err) {
      setRsiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save thresholds.',
      });
    } finally {
      setBusyRsi(null);
    }
  };

  const handleRunRsiAnalyze = async () => {
    setBusyRsi('analyze');
    setRsiFeedback(null);
    try {
      const res = await apiRequest<{
        proposal: RsiTuningProposal;
        aiWarning?: string;
      }>(
        '/api/rsi/analyze',
        {
          method: 'POST',
          body: JSON.stringify({ useCarbonThinking }),
        },
        token
      );
      await onRefresh();
      if (res.aiWarning) {
        setRsiFeedback({
          kind: 'warning',
          text: `Deterministic RSI proposal ${res.proposal.proposalId} generated (+${res.proposal.verifiedReplayGainPct}% verified replay gain). Gemini 4 Carbon note: ${res.aiWarning}`,
        });
      } else {
        setRsiFeedback({
          kind: 'info',
          text: `Generated RSI proposal ${res.proposal.proposalId} targeting ${res.proposal.observedBottleneck} (+${res.proposal.verifiedReplayGainPct}% verified replay gain).`,
        });
      }
    } catch (err) {
      setRsiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'RSI analysis failed.',
      });
    } finally {
      setBusyRsi(null);
    }
  };

  const handleApplyProposal = async (proposalId: string) => {
    setBusyRsi(`apply-${proposalId}`);
    setRsiFeedback(null);
    try {
      await apiRequest('/api/rsi/apply', { method: 'POST', body: JSON.stringify({ proposalId }) }, token);
      await onRefresh();
      setRsiFeedback({
        kind: 'info',
        text: `Applied RSI retuning proposal ${proposalId} to siliconEngine.ts after passing all falsification invariants.`,
      });
    } catch (err) {
      setRsiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to apply RSI proposal.',
      });
    } finally {
      setBusyRsi(null);
    }
  };

  const handleRollbackCompiler = async () => {
    setBusyRsi('rollback');
    setRsiFeedback(null);
    try {
      await apiRequest('/api/rsi/rollback', { method: 'POST', body: JSON.stringify({}) }, token);
      await onRefresh();
      setRsiFeedback({
        kind: 'info',
        text: 'Executed zero-copy rollback to previous siliconEngine.ts parameter version.',
      });
    } catch (err) {
      setRsiFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Rollback failed.',
      });
    } finally {
      setBusyRsi(null);
    }
  };

  const pollInteraction = async (interactionId: string) => {
    try {
      const status = await apiRequest<DeepResearchStatus>(
        `/api/ai/research/${encodeURIComponent(interactionId)}`,
        { method: 'GET' },
        token
      );
      setResearchState(status);
      if (status.status === 'completed' || status.status === 'failed' || status.status === 'cancelled') {
        setResearchBusy(false);
        return;
      }
      pollTimerRef.current = window.setTimeout(() => {
        void pollInteraction(interactionId);
      }, 6000);
    } catch (err) {
      setResearchBusy(false);
      setResearchError(err instanceof Error ? err.message : 'Failed to poll Deep Research agent.');
    }
  };

  const handleStartDeepResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
    }
    setResearchBusy(true);
    setResearchError(null);
    setResearchState(null);
    try {
      const started = await apiRequest<{ interactionId: string; status: string }>(
        '/api/ai/research/start',
        { method: 'POST', body: JSON.stringify({ topic: researchTopic }) },
        token
      );
      setResearchState({
        interactionId: started.interactionId,
        status: started.status,
        stepCount: 0,
        thoughts: [],
        searchQueries: [],
        report: '',
        error: null,
      });
      pollTimerRef.current = window.setTimeout(() => {
        void pollInteraction(started.interactionId);
      }, 4000);
    } catch (err) {
      setResearchBusy(false);
      setResearchError(err instanceof Error ? err.message : 'Failed to start Deep Research.');
    }
  };

  const handleSearchGrounding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSearchBusy(true);
    setSearchError(null);
    try {
      const res = await apiRequest<GroundedSearchResult>(
        '/api/ai/search-grounding',
        { method: 'POST', body: JSON.stringify({ query: searchQuery }) },
        token
      );
      setSearchResult(res);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Google Search Grounding request failed.');
    } finally {
      setSearchBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recursive Self-Improvement Engine · siliconEngine.ts v{compilerParams.version} · Autonomous Research
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            RSI Compiler Loop & Deep Research
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busyRsi !== null}
            onClick={handleToggleAutoRsi}
            role="switch"
            aria-checked={rsi.config.enabled}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              rsi.config.enabled
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            Auto-RSI Monitor: {rsi.config.enabled ? 'Active' : 'Paused'}
          </button>

          <button
            type="button"
            disabled={busyRsi !== null || rsi.historyCount === 0}
            onClick={handleRollbackCompiler}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Rollback ({rsi.historyCount})
          </button>

          <button
            type="button"
            disabled={busyRsi !== null}
            onClick={handleRunRsiAnalyze}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {busyRsi === 'analyze' ? 'Analyzing Telemetry...' : 'Run RSI Telemetry Analysis'}
          </button>
        </div>
      </div>

      {rsiFeedback && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 text-sm ${
            rsiFeedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
              : rsiFeedback.kind === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
          }`}
        >
          {rsiFeedback.text}
        </div>
      )}

      {/* KPI Strip: Live siliconEngine.ts Twill Schedule Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Compiler Version</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            v{compilerParams.version}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ring D={compilerParams.ringDepthD} · Tile {compilerParams.tileSizeKB} KB · Poly O{compilerParams.fmaPolyOrder}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Twill Effective Throughput</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {twillMetrics.effectiveCpuTflops} / {twillMetrics.effectiveGpuTflops}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            CPU SIMD / SR-IOV GPU TFLOPS · {twillMetrics.memoryBandwidthGBs} GB/s
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">SFU Stall Mitigation</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {twillMetrics.sfuStallReductionPct}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sollya rel err {sollyaProbe.relativeError.toExponential(1)} · Observed stall {governorSummary.avgSfuStallPct}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Falsification Suite</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              falsification.passed
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {falsification.checks.filter((c) => c.passed).length}/{falsification.checks.length} Pass
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            UE5M3 headroom {ue5m3Probe.headroomVsE4m3}× vs E4M3
          </p>
        </div>
      </div>

      {/* Main RSI Control Grid: Compiler Parameters + Telemetry Trigger Config */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Live siliconEngine.ts Parameter State & Falsification Checklist */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Active siliconEngine.ts Parameters & Static Invariants
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                All RSI compiler mutations must pass 100% of CAKE IR / Teal invariants prior to atomic swap.
              </p>
            </div>
            <Cpu className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Tawa Ring Depth (D)</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.ringDepthD} slots
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Tile Footprint</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.tileSizeKB} KB
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Sollya FMA Order</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                Order-{compilerParams.fmaPolyOrder} ({sollyaProbe.fmaCycles} cycles)
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Conditional Rescale</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.conditionalSoftmaxRescale ? 'Enabled (FA4)' : 'Disabled'}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">UE5M3 Refresh (D)</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                Every {compilerParams.ue5m3RefreshIntervalD} steps
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Weave Comm SM Cap</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.weaveCommSmCap} SMs
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Crossover Ratio</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.crossoverFlopRatio}×
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Dark Silicon Floor</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.speculationThermalFloorPct}% headroom
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">1D Linearized LUT</p>
              <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {compilerParams.linearizedLut1D ? 'AVX-512 Active' : 'Disabled'}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              falsificationSuite Verification Proofs
            </p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {falsification.checks.map((chk) => (
                <div key={chk.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{chk.name}</p>
                    <p className="text-slate-500 dark:text-slate-400 mt-0.5">{chk.detail}</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 font-mono font-semibold shrink-0 ${
                      chk.passed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {chk.passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {chk.passed ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Autonomous Monitoring Policy & Gemini 4 Carbon High-Thinking Synthesis */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  RSI Trigger Policy & High-Thinking Gate
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Monitors Governor telemetry window and triggers verified compiler retuning.
                </p>
              </div>
              <Sliders className="h-4 w-4 text-slate-400 shrink-0" />
            </div>

            <form onSubmit={handleSaveThresholds} className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="rsi-slo-target" className="font-medium text-slate-700 dark:text-slate-300">
                    SLO Attainment Floor (%)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{sloTargetPct}%</span>
                </div>
                <input
                  id="rsi-slo-target"
                  type="range"
                  min={80}
                  max={99}
                  value={sloTargetPct}
                  onChange={(e) => setSloTargetPct(Number(e.target.value))}
                  className="w-full accent-slate-900 dark:accent-sky-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="rsi-sfu-thresh" className="font-medium text-slate-700 dark:text-slate-300">
                    SFU Stall Trigger (%)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {sfuStallThresholdPct}%
                  </span>
                </div>
                <input
                  id="rsi-sfu-thresh"
                  type="range"
                  min={5}
                  max={45}
                  value={sfuStallThresholdPct}
                  onChange={(e) => setSfuStallThresholdPct(Number(e.target.value))}
                  className="w-full accent-slate-900 dark:accent-sky-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <label htmlFor="rsi-thermal-thresh" className="font-medium text-slate-700 dark:text-slate-300">
                    Thermal Headroom Trigger (%)
                  </label>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {thermalFloorTriggerPct}%
                  </span>
                </div>
                <input
                  id="rsi-thermal-thresh"
                  type="range"
                  min={15}
                  max={45}
                  value={thermalFloorTriggerPct}
                  onChange={(e) => setThermalFloorTriggerPct(Number(e.target.value))}
                  className="w-full accent-slate-900 dark:accent-sky-400 cursor-pointer"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useCarbonThinking}
                    onChange={(e) => setUseCarbonThinking(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 accent-slate-900 dark:accent-sky-400"
                  />
                  <span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      Attach Gemini 4 Carbon High-Thinking Synthesis
                    </span>
                    <span className="block text-slate-500 dark:text-slate-400 mt-0.5">
                      Runs server-side <code className="font-mono">gemini-4-carbon</code> (<code className="font-mono">ThinkingLevel.HIGH</code>) alongside deterministic replay proof.
                    </span>
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={busyRsi !== null}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
              >
                Save Trigger Thresholds
              </button>
            </form>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            Observed telemetry window: {governorSummary.totalDispatches} dispatches · {governorSummary.sloAttainmentPct}% SLO · {governorSummary.avgLatencyUs} µs avg latency
          </div>
        </section>
      </div>

      {/* RSI Proposals Ledger */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              RSI Compiler Retuning Proposals
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Each candidate parameter set is replay-benchmarked against the live Governor telemetry window and verified before deployment.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {rsi.proposals.length} proposal(s)
          </span>
        </div>

        {rsi.proposals.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
            No RSI proposals generated yet. Click <span className="font-medium text-slate-800 dark:text-slate-200">Run RSI Telemetry Analysis</span> above to inspect observed Governor telemetry and synthesize a verified compiler retune.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rsi.proposals.map((prop) => (
              <div key={prop.proposalId} className="py-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {prop.proposalId}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-medium text-sky-700 dark:text-sky-400">
                        {prop.observedBottleneck}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span
                        className={`font-mono font-semibold ${
                          prop.status === 'APPLIED'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : prop.status === 'REJECTED'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {prop.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{prop.rationale}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{prop.verifiedReplayGainPct}% replay gain
                    </span>
                    {prop.status === 'PROPOSED' && prop.falsification.passed && (
                      <button
                        type="button"
                        disabled={busyRsi !== null}
                        onClick={() => handleApplyProposal(prop.proposalId)}
                        className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Apply v{prop.candidateParams.version}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Ring D: {prop.baselineParams.ringDepthD} -&gt; {prop.candidateParams.ringDepthD}</span>
                  <span>Tile: {prop.baselineParams.tileSizeKB}K -&gt; {prop.candidateParams.tileSizeKB}K</span>
                  <span>FMA Poly: O{prop.baselineParams.fmaPolyOrder} -&gt; O{prop.candidateParams.fmaPolyOrder}</span>
                  <span>Weave SMs: {prop.baselineParams.weaveCommSmCap} -&gt; {prop.candidateParams.weaveCommSmCap}</span>
                  <span>Thermal Floor: {prop.baselineParams.speculationThermalFloorPct}% -&gt; {prop.candidateParams.speculationThermalFloorPct}%</span>
                </div>

                {prop.aiDeepAnalysis && (
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
                      Gemini 4 Carbon (ThinkingLevel.HIGH) Synthesis
                    </p>
                    {prop.aiDeepAnalysis}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Grid: Autonomous Deep Research + Live Google Search Grounding */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Autonomous Deep Research (deep-research-preview-04-2026) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Autonomous Deep Research Agent
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Multi-step hardware literature & benchmark synthesis via <code className="font-mono">deep-research-preview-04-2026</code>.
              </p>
            </div>
            <Globe className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <form onSubmit={handleStartDeepResearch} className="space-y-3">
            <label htmlFor="deep-research-topic" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Research Brief
            </label>
            <textarea
              id="deep-research-topic"
              rows={3}
              value={researchTopic}
              onChange={(e) => setResearchTopic(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={researchBusy || !researchTopic.trim()}
              className="rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {researchBusy ? 'Research Agent Running...' : 'Launch Deep Research'}
            </button>
          </form>

          {researchError && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200"
            >
              {researchError}
            </div>
          )}

          {researchState && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center justify-between font-mono text-slate-600 dark:text-slate-400">
                <span>ID: {researchState.interactionId.slice(0, 14)}…</span>
                <span>
                  Status: <strong className="text-slate-900 dark:text-slate-100">{researchState.status}</strong> · {researchState.stepCount} steps
                </span>
              </div>

              {researchState.searchQueries.length > 0 && (
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">Executed Web Queries</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                    {researchState.searchQueries.slice(0, 6).map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {researchState.thoughts.length > 0 && (
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">Live Reasoning Summary</p>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {researchState.thoughts[researchState.thoughts.length - 1]}
                  </p>
                </div>
              )}

              {researchState.report && (
                <div className="max-h-72 overflow-y-auto rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {researchState.report}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Live Google Search Grounding (gemini-4-hydrogen + googleSearch) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Live Hardware & Standards Search Grounding
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Real-time web verification with citations via <code className="font-mono">gemini-4-hydrogen</code> + Google Search.
              </p>
            </div>
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <form onSubmit={handleSearchGrounding} className="space-y-3">
            <label htmlFor="grounded-search-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Verification Query
            </label>
            <div className="flex gap-2">
              <input
                id="grounded-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={searchBusy || !searchQuery.trim()}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {searchBusy ? 'Searching...' : 'Verify Live'}
              </button>
            </div>
          </form>

          {searchError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
            >
              {searchError}
            </div>
          )}

          {searchResult && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="max-h-60 overflow-y-auto rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {searchResult.text}
              </div>
              {searchResult.sources.length > 0 && (
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-1.5">Verified Citations</p>
                  <ul className="space-y-1">
                    {searchResult.sources.map((src, i) => (
                      <li key={i} className="truncate">
                        <a
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sky-700 dark:text-sky-400 hover:underline"
                        >
                          {src.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
