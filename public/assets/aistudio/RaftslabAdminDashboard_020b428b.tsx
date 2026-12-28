import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  UserPlus,
  XCircle,
} from 'lucide-react';
import {
  apiRequest,
  fetchAuditLogs,
  type AuthSessionClient,
  type FabricStateResponse,
} from '../lib/api';
import type { AuditLogRecord, BusRailId } from '../engine/contracts';
import { BUS_STATE_COLORS } from '../engine/busStateMachine';

interface RaftslabAdminDashboardProps {
  fabric: FabricStateResponse;
  token: string | null;
  onRefresh: () => Promise<void>;
  onAuthChange: (token: string | null, session: AuthSessionClient | null) => void;
}

interface ComplianceControl {
  id: string;
  name: string;
  scope: 'SOFTWARE_ENFORCED' | 'OPERATIONAL_HSM_PREREQ';
  status: string;
  evidence: string;
}

interface ManagedUserRow {
  id: number;
  email: string;
  display_name: string;
  role: 'Admin' | 'Operator' | 'Auditor';
  created_at: string;
}

interface ExportAuditResponse {
  fileName: string;
  plainSummary: {
    exportedAt: string;
    exportedBy: string;
    recordCount: number;
    chainValid: boolean;
    latestLamportHash: string;
    epoch: number;
  };
  encryptedBundle: {
    alg: string;
    ivHex: string;
    authTagHex: string;
    ciphertextHex: string;
  };
}

interface ApiSpecResponse {
  name: string;
  version: string;
  endpoints: Array<{ method: string; path: string; description: string }>;
}

export const RaftslabAdminDashboard: React.FC<RaftslabAdminDashboardProps> = ({
  fabric,
  token,
  onRefresh,
  onAuthChange,
}) => {
  const { switchboard, auditChain, auth } = fabric;

  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [chainStatus, setChainStatus] = useState(auditChain);
  const [compliance, setCompliance] = useState<{ baseline: string; controls: ComplianceControl[] } | null>(null);
  const [apiSpec, setApiSpec] = useState<ApiSpecResponse | null>(null);
  const [managedUsers, setManagedUsers] = useState<ManagedUserRow[]>([]);

  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [lastExport, setLastExport] = useState<ExportAuditResponse | null>(null);

  // Auth / First-Run Claim forms
  const [authEmail, setAuthEmail] = useState('admin@vgpu-fabric.local');
  const [authDisplayName, setAuthDisplayName] = useState('Principal Fabric Admin');
  const [authPasscode, setAuthPasscode] = useState('');

  // Managed User Provisioning form (Admin only)
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<'Admin' | 'Operator' | 'Auditor'>('Auditor');
  const [newUserPasscode, setNewUserPasscode] = useState('');

  const loadAdminData = async () => {
    try {
      const [auditData, compData, specData, authStatus] = await Promise.all([
        fetchAuditLogs(token),
        apiRequest<{ baseline: string; controls: ComplianceControl[] }>('/api/compliance/status', { method: 'GET' }, token),
        apiRequest<ApiSpecResponse>('/api/spec', { method: 'GET' }, token),
        apiRequest<{ users: ManagedUserRow[] }>('/api/auth/status', { method: 'GET' }, token),
      ]);
      setLogs(auditData.logs);
      setChainStatus(auditData.verification);
      setCompliance(compData);
      setApiSpec(specData);
      setManagedUsers(authStatus.users ?? []);
    } catch {
      // keep existing view state if background refresh fails
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [token, switchboard.registers.CR4]);

  const handleVerifyChain = async () => {
    setBusy('verify');
    setFeedback(null);
    try {
      const res = await apiRequest<FabricStateResponse['auditChain']>(
        '/api/audit/verify-chain',
        { method: 'GET' },
        token
      );
      setChainStatus(res);
      await loadAdminData();
      setFeedback({
        kind: res.valid ? 'info' : 'error',
        text: res.valid
          ? `Cryptographic verification succeeded across all ${res.checkedRecords} SHA-256 Lamport-chained records (SQLite integrity: ${res.sqliteIntegrity}).`
          : `Audit chain integrity breach detected at record #${res.brokenAtId}.`,
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Chain verification failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleExportEncryptedReport = async () => {
    setBusy('export');
    setFeedback(null);
    try {
      const res = await apiRequest<ExportAuditResponse>(
        '/api/audit/export',
        { method: 'POST', body: JSON.stringify({}) },
        token
      );
      setLastExport(res);
      // Trigger browser download of AES-256-GCM encrypted compliance bundle
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      await loadAdminData();
      await onRefresh();
      setFeedback({
        kind: 'info',
        text: `Exported AES-256-GCM encrypted audit report '${res.fileName}' (${res.plainSummary.recordCount} chained records).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Export requires an authenticated Admin, Operator, or Auditor session.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleClaimOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('auth');
    setFeedback(null);
    try {
      const endpoint = auth.claimRequired ? '/api/auth/claim-admin' : '/api/auth/login';
      const payload = auth.claimRequired
        ? { email: authEmail, displayName: authDisplayName, passcode: authPasscode }
        : { email: authEmail, passcode: authPasscode };

      const res = await apiRequest<{ token: string; session: AuthSessionClient }>(
        endpoint,
        { method: 'POST', body: JSON.stringify(payload) },
        token
      );
      onAuthChange(res.token, res.session);
      setAuthPasscode('');
      await onRefresh();
      setFeedback({
        kind: 'info',
        text: auth.claimRequired
          ? `Claimed initial Admin account (${res.session.email}) under ACSC ISM-1559 scrypt policy.`
          : `Authenticated as ${res.session.email} (${res.session.role}). Session held strictly in memory.`,
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Authentication failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    setBusy('logout');
    setFeedback(null);
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', body: JSON.stringify({}) }, token);
      onAuthChange(null, null);
      await onRefresh();
      setFeedback({ kind: 'info', text: 'Signed out and persisted Bearer token jti to SQLite revocation table.' });
    } catch (err) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'Logout failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('provision');
    setFeedback(null);
    try {
      const res = await apiRequest<{ user: ManagedUserRow }>(
        '/api/admin/users',
        {
          method: 'POST',
          body: JSON.stringify({
            email: newUserEmail,
            displayName: newUserName,
            role: newUserRole,
            passcode: newUserPasscode,
          }),
        },
        token
      );
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPasscode('');
      await loadAdminData();
      setFeedback({
        kind: 'info',
        text: `Provisioned ${res.user.role} account for ${res.user.email}.`,
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: err instanceof Error ? err.message : 'User provisioning failed.' });
    } finally {
      setBusy(null);
    }
  };

  const healthyTiles = switchboard.tiles.filter((t) => t.health === 'NOMINAL' || t.health === 'WARM').length;
  const avgTileTemp = Math.round(
    switchboard.tiles.reduce((acc, t) => acc + t.tempC, 0) / Math.max(1, switchboard.tiles.length)
  );
  const railList = (['sec', 'vchip', 'vdb', 'vgpu'] as BusRailId[]).map((id) => switchboard.rails[id]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            RaftSlab State Machine · Cryptographic Log Audit · ACSC ISM Dec 2026 Posture
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            RaftSlab Administrative Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleVerifyChain}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {busy === 'verify' ? 'Verifying Chain...' : 'Verify Audit Chain'}
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleExportEncryptedReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {busy === 'export' ? 'Encrypting Report...' : 'Export Encrypted Audit Report'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Top KPI Strip: RaftSlab Health & Cryptographic Chain Verification */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Silicon Tile Health</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {healthyTiles} / {switchboard.tiles.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Avg die temp {avgTileTemp}°C · Headroom {switchboard.thermalHeadroomPct}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Lamport Log Verification</p>
          <p
            className={`mt-2 font-mono text-2xl font-semibold ${
              chainStatus.valid
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {chainStatus.valid ? 'VERIFIED' : 'TAMPERED'}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {chainStatus.checkedRecords} records · SQLite {chainStatus.sqliteIntegrity}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">RaftSlab Epoch & Merkle</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            EP-{switchboard.registers.CR4}
          </p>
          <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
            #{chainStatus.latestLamportHash.slice(0, 14)}…
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">RBAC Session Posture</p>
          <p className="mt-2 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
            {auth.session ? auth.session.role : auth.claimRequired ? 'Claim Needed' : 'Guest Read'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {auth.session ? auth.session.email : 'Memory-only Bearer auth'}
          </p>
        </div>
      </div>

      {/* Real-Time 16-Tile Health Matrix & 4 Bus Rail Cryptographic State */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Real-Time 16-Tile Silicon Health & RaftSlab Bus Verification
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live telemetry bound directly to <code className="font-mono">busStateMachine.ts</code> (West AVX-512 L3 CAT tiles + East Intel Xe SR-IOV tiles).
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            CR0={switchboard.registers.CR0} · CR1={switchboard.registers.CR1}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-4 font-medium">Tile</th>
                <th className="py-2 pr-4 font-medium">Die Domain</th>
                <th className="py-2 pr-4 font-medium">Isolation Handle</th>
                <th className="py-2 pr-4 font-medium">Active</th>
                <th className="py-2 pr-4 font-medium">Utilization</th>
                <th className="py-2 pr-4 font-medium">Temp</th>
                <th className="py-2 font-medium text-right">Health</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {switchboard.tiles.map((tile) => (
                <tr key={tile.id}>
                  <td className="py-2 pr-4 font-semibold text-slate-900 dark:text-slate-100">{tile.label}</td>
                  <td className="py-2 pr-4 font-sans text-slate-600 dark:text-slate-300">
                    {tile.side === 'west-cpu' ? 'West CPU (AVX-512)' : 'East GPU (SR-IOV)'}
                  </td>
                  <td className="py-2 pr-4 text-slate-600 dark:text-slate-400">
                    {tile.side === 'west-cpu'
                      ? `CAT C${tile.cacheColorId} (${tile.catWayMaskHex})`
                      : tile.sriovVf}
                  </td>
                  <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">{tile.active ? 'Online' : 'Idle'}</td>
                  <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">{tile.utilizationPct}%</td>
                  <td className="py-2 pr-4 text-slate-700 dark:text-slate-300">{tile.tempC}°C</td>
                  <td
                    className={`py-2 text-right font-semibold ${
                      tile.health === 'NOMINAL'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : tile.health === 'WARM' || tile.health === 'DEGRADED'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {tile.health}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 4 RaftSlab Bus Rails Summary */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {railList.map((rail) => (
            <div
              key={rail.id}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between font-mono">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{rail.id.toUpperCase()}</span>
                <span style={{ color: BUS_STATE_COLORS[rail.lifecycle] }} className="font-semibold">
                  {rail.lifecycle}
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 truncate">{rail.label}</p>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {rail.latencyUs} µs · Merkle #{rail.merkleHash.slice(0, 10)}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Last Exported AES-256-GCM Bundle Summary (if generated) */}
      {lastExport && (
        <section className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-emerald-900 dark:text-emerald-200">
              Latest Exported Compliance Bundle — {lastExport.fileName}
            </h2>
            <span className="font-mono text-emerald-800 dark:text-emerald-300">
              {lastExport.encryptedBundle.alg}
            </span>
          </div>
          <p className="text-emerald-800 dark:text-emerald-300">
            Exported by {lastExport.plainSummary.exportedBy} at {lastExport.plainSummary.exportedAt} · {lastExport.plainSummary.recordCount} chained records · Chain valid: {String(lastExport.plainSummary.chainValid)}
          </p>
          <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 break-all">
            IV: {lastExport.encryptedBundle.ivHex} · AuthTag: {lastExport.encryptedBundle.authTagHex}
          </p>
        </section>
      )}

      {/* Two-Column Middle: RBAC Authentication / Claim + ACSC ISM Compliance Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* RBAC Auth, First-Run Admin Claim & Managed Users */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {auth.session
                  ? 'Active RBAC Session'
                  : auth.claimRequired
                    ? 'First-Run Admin Claim'
                    : 'Operator Sign-In'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                ACSC ISM-1559 12-char scrypt · SQLite lockout &amp; <code className="font-mono">jti</code> revocation
              </p>
            </div>
            <KeyRound className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          {!auth.session ? (
            <form onSubmit={handleClaimOrLogin} className="space-y-3">
              <div>
                <label htmlFor="admin-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Enterprise Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              {auth.claimRequired && (
                <div>
                  <label htmlFor="admin-display-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Admin Display Name
                  </label>
                  <input
                    id="admin-display-name"
                    type="text"
                    required
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Passcode (&ge;12 chars, upper, lower, digit, symbol)
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  minLength={12}
                  value={authPasscode}
                  onChange={(e) => setAuthPasscode(e.target.value)}
                  placeholder="Enter strong ISM-1559 passcode"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={busy !== null}
                className="w-full rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {auth.claimRequired ? 'Claim Initial Admin Account' : 'Sign In'}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  {auth.session.displayName} ({auth.session.role})
                </p>
                <p className="font-mono text-slate-500 dark:text-slate-400">{auth.session.email}</p>
                <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Token jti: {auth.session.jti.slice(0, 12)}… · Memory-only Bearer
                </p>
              </div>

              <button
                type="button"
                disabled={busy !== null}
                onClick={handleLogout}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Sign Out &amp; Revoke Token
              </button>

              {auth.session.role === 'Admin' && (
                <form onSubmit={handleCreateUser} className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <UserPlus className="h-3.5 w-3.5" />
                    Provision RBAC Account
                  </div>
                  <input
                    type="email"
                    required
                    aria-label="New user email"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="auditor@enterprise.local"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      aria-label="New user display name"
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Display name"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <select
                      aria-label="New user role"
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value as 'Admin' | 'Operator' | 'Auditor')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="Auditor">Auditor</option>
                      <option value="Operator">Operator</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </div>
                  <input
                    type="password"
                    required
                    minLength={12}
                    aria-label="New user passcode"
                    value={newUserPasscode}
                    onChange={(e) => setNewUserPasscode(e.target.value)}
                    placeholder="Strong passcode (>=12 chars)"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null}
                    className="w-full rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                  >
                    Create User
                  </button>
                </form>
              )}

              {managedUsers.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
                  <p className="font-medium text-slate-700 dark:text-slate-300">Provisioned Accounts ({managedUsers.length})</p>
                  {managedUsers.map((u) => (
                    <div key={u.id} className="flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="truncate">{u.email}</span>
                      <span className="text-slate-900 dark:text-slate-200 shrink-0">{u.role}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* ACSC ISM Dec 2026 Compliance Posture Matrix */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                ACSC ISM Dec 2026 Security Posture
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {compliance?.baseline ?? 'Software-enforced runtime controls vs. external HSM/FIDO2 operational prerequisites'}
              </p>
            </div>
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {(compliance?.controls ?? []).map((ctrl) => (
              <div key={ctrl.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{ctrl.id}</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{ctrl.name}</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">{ctrl.evidence}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 font-mono font-semibold shrink-0 ${
                    ctrl.status === 'ENFORCED'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : ctrl.status === 'OPERATIONAL_PREREQ'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {ctrl.status === 'ENFORCED' ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : ctrl.status === 'OPERATIONAL_PREREQ' ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  {ctrl.status}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Cryptographic SHA-256 Lamport Audit Ledger Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Immutable Cryptographic Audit Ledger (SHA-256 Lamport Chain)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Append-only SQLite WAL records serialized via <code className="font-mono">BEGIN IMMEDIATE</code> with AES-256-GCM encrypted envelopes.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Showing latest {logs.length} of {chainStatus.checkedRecords}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2 pr-3 font-medium">ID</th>
                <th className="py-2 pr-3 font-medium">Action</th>
                <th className="py-2 pr-3 font-medium">Actor</th>
                <th className="py-2 pr-3 font-medium">Summary</th>
                <th className="py-2 pr-3 font-medium">Lamport Hash</th>
                <th className="py-2 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.slice(0, 20).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 pr-3 font-mono text-slate-500 dark:text-slate-400 tabular-nums">#{log.id}</td>
                  <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {log.actorEmail}
                  </td>
                  <td className="py-2 pr-3 text-slate-700 dark:text-slate-300 max-w-md truncate">{log.summary}</td>
                  <td className="py-2 pr-3 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {log.lamportHash.slice(0, 12)}…
                  </td>
                  <td
                    className={`py-2 text-right font-mono font-semibold whitespace-nowrap ${
                      log.status === 'VERIFIED' || log.status === 'APPLIED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : log.status === 'ROLLED_BACK'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {log.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Plug-In Integration REST Reference */}
      {apiSpec && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {apiSpec.name} (v{apiSpec.version})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drop-in REST endpoints for integrating external SDR, SQL, graphics, or financial runtimes.
              </p>
            </div>
            <Terminal className="h-4 w-4 text-slate-400 shrink-0" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {apiSpec.endpoints.map((ep) => (
              <div
                key={`${ep.method}-${ep.path}`}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-3"
              >
                <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  <span className="text-sky-700 dark:text-sky-400">{ep.method}</span> {ep.path}
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-400">{ep.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
