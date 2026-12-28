import React, { useState } from 'react';
import { AlertTriangle, Check, Cpu, Lock, RefreshCw, ShieldAlert, ShieldCheck, Zap } from 'lucide-react';
import type { BusRailId, SwitchboardPreset } from '../engine/contracts';
import { BUS_STATE_COLORS } from '../engine/busStateMachine';
import {
  applySwitchboardPreset,
  clearHardwareEstop,
  engageHardwareEstop,
  transitionBusRail,
  updateActionPredicates,
  updateCpuAllocation,
  updateEnvironment,
  type FabricStateResponse,
} from '../lib/api';

interface SiliconSwitchboardViewProps {
  fabric: FabricStateResponse;
  token: string | null;
  onRefresh: () => Promise<void>;
  onRequireAuth: () => void;
}

const LIFECYCLE_STAGES = [
  'BLUEPRINT',
  'PENDING',
  'VERIFIED',
  'FALSIFIED_SAFE',
  'SEALED_GOLD',
  'FAULT',
] as const;

export const SiliconSwitchboardView: React.FC<SiliconSwitchboardViewProps> = ({
  fabric,
  token,
  onRefresh,
  onRequireAuth,
}) => {
  const { switchboard, arefRing } = fabric;
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [selectedRail, setSelectedRail] = useState<BusRailId>('vchip');
  const [clearJustification, setClearJustification] = useState(
    'Verified hardware fence integrity and operator clearance.'
  );

  const runAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusyAction(label);
    setFeedback(null);
    try {
      await fn();
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Operation failed.';
      setFeedback({ kind: 'error', text: msg });
      if (/Authentication required|401/i.test(msg)) {
        onRequireAuth();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const westTiles = switchboard.tiles.filter((t) => t.side === 'west-cpu');
  const eastTiles = switchboard.tiles.filter((t) => t.side === 'east-gpu');
  const railList = (['sec', 'vchip', 'vdb', 'vgpu'] as BusRailId[]).map((id) => switchboard.rails[id]);
  const activeRail = switchboard.rails[selectedRail];
  const activeCpuCount = westTiles.filter((t) => t.active).length;
  const activeGpuCount = eastTiles.filter((t) => t.active).length;

  return (
    <div className="space-y-8">
      {/* Page Title + Instant Mode Presets */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Zone 2 Hardware Sequencer · 16 Silicon Tiles · 23-Byte CR0–CR4 Wire Bus
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Sovereign Silicon Switchboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Switchboard Routing Presets"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800"
          >
            {(
              [
                { id: 'all-private', label: 'All-Private' },
                { id: 'hybrid-smart', label: 'Hybrid Smart' },
                { id: 'cloud-surge', label: 'Cloud Surge' },
              ] as Array<{ id: SwitchboardPreset; label: string }>
            ).map((preset) => {
              const isSelected = switchboard.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => runAction(`preset-${preset.id}`, () => applySwitchboardPreset(preset.id, token))}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {!switchboard.estopEngaged ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction('estop', () =>
                  engageHardwareEstop('Operator triggered immediate hardware E-Stop', token)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Engage E-Stop
            </button>
          ) : (
            <span className="text-xs font-semibold text-red-600 dark:text-red-400 whitespace-nowrap">
              Fenced E-Stop Active (0 Bytes Mutated)
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
              : 'border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* E-Stop Recovery Bar when Engaged */}
      {switchboard.estopEngaged && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-red-900 dark:text-red-200">
                Write Fence Locked — Fenced E-Stop Engaged
              </h2>
              <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">
                {switchboard.estopReason || 'All mutating kernel dispatches return HTTP 423 with 0 bytes mutated.'}
              </p>
            </div>
            <span className="font-mono text-xs text-red-700 dark:text-red-300">
              mlock key-shred ready · 0.157 µs
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <label className="sr-only" htmlFor="estop-justification">
              Override Justification
            </label>
            <input
              id="estop-justification"
              type="text"
              value={clearJustification}
              onChange={(e) => setClearJustification(e.target.value)}
              placeholder="Enter clearance justification (>= 12 chars)"
              className="flex-1 rounded-lg border border-red-200 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                runAction('clear-estop', () =>
                  clearHardwareEstop('raftslab:write-fence', clearJustification, token)
                )
              }
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Authorize & Clear E-Stop
            </button>
          </div>
        </div>
      )}

      {/* Primary Focal Anchor: Precision Anodized Silicon Die & 4 Inlaid Bus Rails */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Central Silicon Substrate & Inlaid Bus Deck
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              West Private Vault ({activeCpuCount}/8 AVX-512 CPU) · Luminous Spine · East SR-IOV Offload ({activeGpuCount}/8 GPU) · Frosted Write Fence (X = +2.75)
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>CR0 {switchboard.registers.CR0}</span>
            <span aria-hidden="true">·</span>
            <span>CR1 {switchboard.registers.CR1}</span>
            <span aria-hidden="true">·</span>
            <span>EP-{switchboard.registers.CR4}</span>
          </div>
        </div>

        {/* Precision Hardware Instrument Panel */}
        <div
          data-testid="silicon-die-substrate"
          className="bg-slate-950 p-6 text-slate-100"
        >
          {/* Top Substrate Split: West CPU Tiles | Central Spine | East GPU Tiles | Write Fence */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
            {/* West 8 CPU Tiles */}
            <div className="xl:col-span-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-emerald-400">West CPU Die · L3 CAT Colored</span>
                <span className="font-mono tabular-nums">{switchboard.cpuAllocationPct}% Allocation</span>
              </div>
              <div className="grid grid-cols-4 gap-2.5">
                {westTiles.map((tile) => (
                  <div
                    key={tile.id}
                    className={`rounded-lg border p-3 transition-colors ${
                      tile.health === 'ISOLATED'
                        ? 'border-red-900/70 bg-red-950/30 text-red-300'
                        : tile.health === 'DEGRADED'
                          ? 'border-amber-700/80 bg-amber-950/30 text-amber-200'
                          : tile.active
                            ? 'border-emerald-500/40 bg-emerald-950/35 text-emerald-100'
                            : 'border-slate-800 bg-slate-900/70 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold">{tile.label}</span>
                      <span className="font-mono text-[11px] tabular-nums">{tile.tempC}°C</span>
                    </div>
                    <div className="mt-2 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          tile.active ? 'bg-emerald-400' : 'bg-slate-700'
                        }`}
                        style={{ width: `${tile.utilizationPct}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <span>C{tile.cacheColorId}</span>
                      <span>{tile.utilizationPct}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Central Spine & Write Fence Divider */}
            <div className="xl:col-span-2 flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-900/70 p-4">
              <div>
                <p className="text-xs font-medium text-slate-300">Central Spine</p>
                <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                  SharedArrayBuffer <span className="font-mono text-slate-200">aref&lt;T&gt;</span> ({arefRing.slotBytes ?? 64}B × D={arefRing.depthD}, gen #{arefRing.generation ?? 0})
                </p>
              </div>
              <div className="my-3 border-t border-slate-800 pt-3 space-y-2 font-mono text-[11px]">
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span className="whitespace-nowrap">Fence</span>
                  <span className={`whitespace-nowrap ${switchboard.estopEngaged ? 'text-red-400' : 'text-emerald-400'}`}>
                    {switchboard.estopEngaged ? 'LOCKED' : 'X=+2.75'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span className="whitespace-nowrap">Headroom</span>
                  <span className={`whitespace-nowrap tabular-nums ${switchboard.thermalHeadroomPct < 20 ? 'text-amber-400' : 'text-slate-200'}`}>
                    {switchboard.thermalHeadroomPct}%
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span className="whitespace-nowrap">NUMA</span>
                  <span className={`whitespace-nowrap ${switchboard.chipletNumaPenalty ? 'text-amber-400' : 'text-slate-300'}`}>
                    {switchboard.chipletNumaPenalty ? '+180µs' : 'Mono'}
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-slate-400 font-mono">
                Wire Delta: <span className="text-sky-300">23 B</span> (44.7×)
              </div>
            </div>

            {/* East 8 GPU Tiles */}
            <div className="xl:col-span-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span
                  className={`font-medium ${
                    switchboard.preset === 'cloud-surge' ? 'text-amber-400' : 'text-sky-400'
                  }`}
                >
                  East GPU Die · Intel Xe SR-IOV Virtual Functions
                </span>
                <span className="font-mono tabular-nums">{100 - switchboard.cpuAllocationPct}% Offload</span>
              </div>
              <div className="grid grid-cols-4 gap-2.5">
                {eastTiles.map((tile) => {
                  const isSurge = switchboard.preset === 'cloud-surge';
                  return (
                    <div
                      key={tile.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        tile.health === 'ISOLATED'
                          ? 'border-red-900/70 bg-red-950/30 text-red-300'
                          : tile.health === 'DEGRADED'
                            ? 'border-red-600/80 bg-red-950/40 text-red-200'
                            : tile.active
                              ? isSurge
                                ? 'border-amber-500/45 bg-amber-950/30 text-amber-100'
                                : 'border-sky-500/40 bg-sky-950/35 text-sky-100'
                              : 'border-slate-800 bg-slate-900/70 text-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold">{tile.label}</span>
                        <span className="font-mono text-[11px] tabular-nums">{tile.tempC}°C</span>
                      </div>
                      <div className="mt-2 h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            tile.active
                              ? isSurge
                                ? 'bg-amber-400'
                                : 'bg-sky-400'
                              : 'bg-slate-700'
                          }`}
                          style={{ width: `${tile.utilizationPct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>{tile.sriovVf}</span>
                        <span>{tile.utilizationPct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4 Inlaid Circuit-Board Bus Rails (Orthogonal Trace State Machine) */}
          <div className="mt-6 pt-6 border-t border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300">
                4 Inlaid Circuit-Board Bus Rails · 6-Stage Orthogonal Trace Lifecycle
              </span>
              <span className="text-xs text-slate-400 font-mono">
                Select any rail to inspect cryptographic trace or inject/recover fault
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {railList.map((rail) => {
                const isSelected = selectedRail === rail.id;
                const stateColor = BUS_STATE_COLORS[rail.lifecycle];
                const isFault = rail.lifecycle === 'FAULT';
                return (
                  <button
                    key={rail.id}
                    type="button"
                    onClick={() => setSelectedRail(rail.id)}
                    className={`flex flex-col justify-between text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                      isFault
                        ? 'border-red-500/70 bg-red-950/30'
                        : isSelected
                          ? 'border-sky-400/70 bg-slate-900'
                          : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="font-mono text-xs font-semibold text-slate-100 truncate">
                        {rail.id.toUpperCase()} · {rail.mode}
                      </span>
                      <span
                        className="font-mono text-[11px] font-semibold shrink-0"
                        style={{ color: stateColor }}
                      >
                        {rail.lifecycle}
                      </span>
                    </div>
                    {/* Orthogonal Trace Line */}
                    <div className="my-2.5 flex items-center gap-1.5 w-full">
                      <div
                        className="h-1 flex-1 rounded-full"
                        style={{
                          backgroundColor: isFault ? '#DC2626' : rail.colorHex,
                          opacity: rail.lifecycle === 'BLUEPRINT' ? 0.45 : 0.95,
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between w-full text-[11px] font-mono text-slate-400 tabular-nums">
                      <span>{rail.latencyUs} µs</span>
                      <span>{rail.throughputGbps} GB/s</span>
                      <span>#{rail.merkleHash.slice(0, 8)}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Rail Lifecycle & Fault Recovery Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/80 px-4 py-3">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-slate-200">
                  {activeRail.label} ({activeRail.id}) · Current State:{' '}
                  <span className="font-mono" style={{ color: BUS_STATE_COLORS[activeRail.lifecycle] }}>
                    {activeRail.lifecycle}
                  </span>
                </div>
                {activeRail.faultMessage ? (
                  <p className="text-xs text-red-300">
                    Fault: {activeRail.faultMessage} · Suggested Fix: {activeRail.suggestedFixPillar}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 font-mono">
                    Stages: {LIFECYCLE_STAGES.join(' -> ')}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeRail.lifecycle === 'FAULT' ? (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('recover-rail', () =>
                        transitionBusRail({ railId: activeRail.id, action: 'recover' }, token)
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    1-Click Recover to SEALED_GOLD
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      runAction('fault-rail', () =>
                        transitionBusRail(
                          {
                            railId: activeRail.id,
                            lifecycle: 'FAULT',
                            faultMessage: 'Adversarial stress probe detected schema/VF boundary divergence',
                            suggestedFixPillar: 'Re-verify CAKE IR bounds & restore L3 CAT mask',
                          },
                          token
                        )
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-700/80 bg-red-950/40 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Run Fault Probe
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Fine-Grained Allocation, Dark Silicon Thermal & Chiplet NUMA Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 p-6 bg-slate-50/70 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="cpu-alloc-slider" className="font-medium text-slate-700 dark:text-slate-300">
                West CPU / East GPU Split
              </label>
              <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {switchboard.cpuAllocationPct}% CPU
              </span>
            </div>
            <input
              id="cpu-alloc-slider"
              type="range"
              min={0}
              max={100}
              step={12.5}
              value={switchboard.cpuAllocationPct}
              disabled={switchboard.estopEngaged || busyAction !== null}
              onChange={(e) =>
                runAction('alloc', () => updateCpuAllocation(Number(e.target.value), token))
              }
              className="w-full accent-slate-900 dark:accent-sky-400 cursor-pointer"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Controls active AVX-512 tiles vs. SR-IOV offload functions.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="thermal-slider" className="font-medium text-slate-700 dark:text-slate-300">
                Dark Silicon Thermal Headroom
              </label>
              <span
                className={`font-mono tabular-nums ${
                  switchboard.thermalHeadroomPct < fabric.compilerParams.speculationThermalFloorPct
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {switchboard.thermalHeadroomPct}%
              </span>
            </div>
            <input
              id="thermal-slider"
              type="range"
              min={5}
              max={95}
              step={5}
              value={switchboard.thermalHeadroomPct}
              disabled={busyAction !== null}
              onChange={(e) =>
                runAction('env-thermal', () =>
                  updateEnvironment(Number(e.target.value), switchboard.chipletNumaPenalty, token)
                )
              }
              className="w-full accent-slate-900 dark:accent-sky-400 cursor-pointer"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Below {fabric.compilerParams.speculationThermalFloorPct}%, governor disables speculation and idles cores.
            </p>
          </div>

          <div className="flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Micro-GPU Chiplet NUMA Penalty
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={switchboard.chipletNumaPenalty}
                disabled={busyAction !== null}
                onClick={() =>
                  runAction('env-numa', () =>
                    updateEnvironment(switchboard.thermalHeadroomPct, !switchboard.chipletNumaPenalty, token)
                  )
                }
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  switchboard.chipletNumaPenalty
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {switchboard.chipletNumaPenalty ? 'Active (+180 µs / -20%)' : 'Monolithic GPU'}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Models cross-die L2 replication tax; forces governor CPU fallback on 16 MB graphics when cheaper.
            </p>
          </div>
        </div>
      </section>

      {/* Two-Column Lower Section: 5 Virtual Control Registers (CR0–CR4) & 5-Predicate Action Lock */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* CR0–CR4 23-Byte Hardware Sequencer Bus */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Virtual Control Registers (CR0–CR4)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  23-byte binary wire delta vs. 1,029-byte JSON (44.7× compression)
                </p>
              </div>
              <Cpu className="h-4 w-4 text-slate-400 shrink-0" />
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2.5 flex items-baseline justify-between gap-4">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-16 shrink-0">CR0</span>
                <span className="font-mono text-sky-700 dark:text-sky-400 shrink-0">{switchboard.registers.CR0}</span>
                <span className="text-slate-600 dark:text-slate-400 text-right truncate">{switchboard.registers.CR0Label}</span>
              </div>
              <div className="py-2.5 flex items-baseline justify-between gap-4">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-16 shrink-0">CR1</span>
                <span className="font-mono text-sky-700 dark:text-sky-400 shrink-0">{switchboard.registers.CR1}</span>
                <span className="text-slate-600 dark:text-slate-400 text-right truncate">{switchboard.registers.CR1Label}</span>
              </div>
              <div className="py-2.5 flex items-baseline justify-between gap-4">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-16 shrink-0">CR2</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 shrink-0">0x{switchboard.registers.CR2}</span>
                <span className="text-slate-500 dark:text-slate-400 text-right truncate">ML-KEM Session Entropy Salt</span>
              </div>
              <div className="py-2.5 flex items-baseline justify-between gap-4">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-16 shrink-0">CR3</span>
                <span className="font-mono text-slate-700 dark:text-slate-300 truncate">{switchboard.registers.CR3.slice(0, 24)}…</span>
                <span className="text-slate-500 dark:text-slate-400 text-right shrink-0">32B Merkle Root</span>
              </div>
              <div className="py-2.5 flex items-baseline justify-between gap-4">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 w-16 shrink-0">CR4</span>
                <span className="font-mono text-emerald-700 dark:text-emerald-400 shrink-0">EP-{switchboard.registers.CR4}</span>
                <span className="text-slate-500 dark:text-slate-400 text-right truncate">Monotonic Lamport Ratchet Clock</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Packed 23-Byte Wire Delta Frame (Hex)
            </p>
            <p className="mt-1 font-mono text-xs text-slate-800 dark:text-slate-200 break-all bg-slate-50 dark:bg-slate-950 rounded-md px-3 py-2 border border-slate-200 dark:border-slate-800">
              {switchboard.wireDeltaHex}
            </p>
          </div>
        </section>

        {/* 5-Predicate Hardware Action Lock */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  5-Predicate Hardware Action Lock
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  All 5 predicates must hold to cross the Write Fence
                </p>
              </div>
              {switchboard.estopEngaged ? (
                <Lock className="h-4 w-4 text-red-500 shrink-0" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              )}
            </div>

            <div className="mt-4 space-y-2.5">
              {(
                [
                  { key: 'policyAllows', label: 'policyAllows', desc: 'ACSC ISM residency & budget policy' },
                  { key: 'leaseValid', label: 'leaseValid', desc: 'Monotonic L3 CAT fencing token' },
                  { key: 'fenceAccepted', label: 'fenceAccepted', desc: 'PII scrubbing & schema validation' },
                  { key: 'verificationPasses', label: 'verificationPasses', desc: 'falsificationSuite invariant audit' },
                  { key: 'requiredApprovalPresent', label: 'requiredApprovalPresent', desc: 'Operator / Cold-Key authorization' },
                ] as const
              ).map((pred) => {
                const active = switchboard.predicates[pred.key];
                return (
                  <div
                    key={pred.key}
                    className="flex items-center justify-between gap-3 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                        {pred.label}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {pred.desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={active}
                      aria-label={`Toggle ${pred.label}`}
                      disabled={busyAction !== null}
                      onClick={() =>
                        runAction(`pred-${pred.key}`, () =>
                          updateActionPredicates({ [pred.key]: !active }, token)
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                      }`}
                    >
                      {active ? <Check className="h-3 w-3" /> : <Zap className="h-3 w-3" />}
                      {active ? 'Pass' : 'Trip'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Fence Gate Verdict</span>
            <span
              className={`font-mono font-semibold ${
                switchboard.estopEngaged
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {switchboard.estopEngaged ? 'FENCED-ESTOP (0B MUTATED)' : 'PERMITTED'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
