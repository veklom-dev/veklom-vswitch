import React, { useState } from 'react';
import { Database, RotateCcw, Search } from 'lucide-react';
import type { TensorShardRecord } from '../engine/virtualDb';
import { apiRequest, type FabricStateResponse } from '../lib/api';

interface VirtualDbMemoryViewProps {
  fabric: FabricStateResponse;
  token: string | null;
  onRefresh: () => Promise<void>;
}

export const VirtualDbMemoryView: React.FC<VirtualDbMemoryViewProps> = ({
  fabric,
  token,
  onRefresh,
}) => {
  const { virtualDb } = fabric;
  const [sqlQuery, setSqlQuery] = useState('SELECT * FROM shards ORDER BY cache_color ASC');
  const [queryRows, setQueryRows] = useState<TensorShardRecord[]>(virtualDb.shards);
  const [queryMeta, setQueryMeta] = useState<{ elapsedUs: number; parsedFilter: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleRunSql = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiRequest<{
        rows: TensorShardRecord[];
        elapsedUs: number;
        parsedFilter: string;
      }>('/api/virtualdb/query', { method: 'POST', body: JSON.stringify({ query: sqlQuery }) }, token);
      setQueryRows(res.rows);
      setQueryMeta({ elapsedUs: res.elapsedUs, parsedFilter: res.parsedFilter });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Query failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (targetEpoch: number) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiRequest<{
        result: { rolledBackTo: number; newEpoch: number; restoredShards: number };
      }>('/api/virtualdb/rollback', { method: 'POST', body: JSON.stringify({ targetEpoch }) }, token);
      setMessage(
        `Zero-copy pointer swap restored EP-${res.result.rolledBackTo} (${res.result.restoredShards} shards) -> new active epoch EP-${res.result.newEpoch}.`
      );
      await onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  };

  const displayedShards = queryMeta ? queryRows : virtualDb.shards;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Layer 1 Durability Spine · Pinned 2 MB HugePages + Intel CAT · Zero In-Place Mutation
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            VirtualDB Cache-Colored Memory & Overlays
          </h1>
        </div>
        <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          Active Epoch EP-{virtualDb.currentEpoch} · {virtualDb.leases.filter((l) => l.active).length}/8 L3 CAT Slices Leased
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
          {message}
        </div>
      )}

      {/* Physical L3 Intel CAT Cache-Color Arena Map */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Intel CAT L3 Cache-Color Arena Leases (C0–C7)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
              A_phys = (V_off × 64B) + (C_k × 4096B) + Base_HugePage_2MB
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
            46.8 GB/s DDR4-3200 (91.4% bus saturation)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }, (_, colorId) => {
            const lease = virtualDb.leases.find((l) => l.cacheColorId === colorId);
            return (
              <div
                key={colorId}
                className={`rounded-lg border p-3.5 ${
                  lease?.active
                    ? 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950'
                    : 'border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Color C{colorId}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {lease ? `0x${lease.catWayMask.toString(16).toUpperCase().padStart(4, '0')}` : 'UNLEASED'}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                  {lease?.active ? lease.tenantId : 'Available for Tenant Admission'}
                </p>
                <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {lease?.active
                    ? `Arena #${lease.hugePageArenaId} · Max ${Math.round(lease.maxBytes / 1024)} KB`
                    : '2 MB HugePage Standby'}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Deterministic SQL Engine Query Runner over Tensor Shards */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Relational Tensor SQL Engine (<span className="font-mono text-sm">sqlEngine.ts</span>)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zero-copy read-only queries across active overlay shards without touching immutable sourceStore.
            </p>
          </div>
          <Database className="h-4 w-4 text-slate-400" />
        </div>

        <form onSubmit={handleRunSql} className="flex flex-col sm:flex-row gap-3">
          <label htmlFor="vdb-sql-input" className="sr-only">
            VirtualDB SQL Query
          </label>
          <input
            id="vdb-sql-input"
            type="text"
            value={sqlQuery}
            onChange={(e) => setSqlQuery(e.target.value)}
            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            Execute Query
          </button>
        </form>

        {queryMeta && (
          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            Returned {displayedShards.length} shard(s) in {queryMeta.elapsedUs} µs · Filter: {queryMeta.parsedFilter}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Shard Key</th>
                <th className="py-2.5 px-3 font-medium">Tenant</th>
                <th className="py-2.5 px-3 font-medium">Color</th>
                <th className="py-2.5 px-3 font-medium text-right">Payload</th>
                <th className="py-2.5 px-3 font-medium">Precision</th>
                <th className="py-2.5 px-3 font-medium">Phys Address</th>
                <th className="py-2.5 pl-3 font-medium text-right">Epoch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {displayedShards.map((shard) => (
                <tr key={shard.shardKey} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{shard.shardKey}</td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{shard.tenantId}</td>
                  <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">C{shard.cacheColorId}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {Math.round(shard.payloadBytes / 1024).toLocaleString()} KB
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{shard.precision}</td>
                  <td className="py-2.5 px-3 text-sky-700 dark:text-sky-400">{shard.physAddressHex}</td>
                  <td className="py-2.5 pl-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    EP-{shard.epoch}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Non-Destructive Overlay Epochs & realitySink WAL */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Zero-Copy Epoch Rollback
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Instant atomic pointer swap to any historical overlay snapshot without rewriting base arenas.
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {virtualDb.availableEpochs.slice(0, 8).map((ep) => (
              <div key={ep} className="py-2.5 flex items-center justify-between gap-3">
                <span className="font-mono text-xs text-slate-900 dark:text-slate-100">
                  EP-{ep} {ep === virtualDb.currentEpoch ? '· Active' : ''}
                </span>
                <button
                  type="button"
                  disabled={busy || ep === virtualDb.currentEpoch}
                  onClick={() => handleRollback(ep)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Rollback
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            realitySink Append-Only WAL
          </h2>
          {virtualDb.wal.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6">
              No delta mutations staged yet. Dispatch a state-mutating kernel from Governor & Benchmarks to record a WAL frame.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">WAL</th>
                    <th className="py-2 px-2 font-medium">Operation</th>
                    <th className="py-2 px-2 font-medium">Shard</th>
                    <th className="py-2 pl-2 font-medium text-right">AES Tag</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {virtualDb.wal.slice(0, 10).map((frame) => (
                    <tr key={frame.walSequenceId}>
                      <td className="py-2 pr-3 tabular-nums text-slate-700 dark:text-slate-300">#{frame.walSequenceId}</td>
                      <td className="py-2 px-2 text-slate-900 dark:text-slate-100">{frame.operation}</td>
                      <td className="py-2 px-2 text-slate-600 dark:text-slate-400 truncate max-w-[180px]">{frame.shardKey}</td>
                      <td className="py-2 pl-2 text-right text-emerald-700 dark:text-emerald-400">
                        {frame.attestationTag ? frame.attestationTag.slice(0, 12) : 'FAST_LANE'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
