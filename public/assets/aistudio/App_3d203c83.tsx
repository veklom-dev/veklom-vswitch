import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  FileSearch,
  KeyRound,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  apiRequest,
  fetchFabricState,
  type AuthSessionClient,
  type FabricStateResponse,
} from './lib/api';
import { SiliconSwitchboardView } from './components/SiliconSwitchboardView';
import { GovernorBenchmarksView } from './components/GovernorBenchmarksView';
import { VirtualDbMemoryView } from './components/VirtualDbMemoryView';
import { RsiDeepResearchView } from './components/RsiDeepResearchView';
import { IntelligenceDocsView } from './components/IntelligenceDocsView';
import { RaftslabAdminDashboard } from './components/RaftslabAdminDashboard';

type NavSectionId =
  | 'switchboard'
  | 'governor'
  | 'virtualdb'
  | 'rsi'
  | 'intelligence'
  | 'raftslab-admin';

const NAV_ITEMS: Array<{
  id: NavSectionId;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'switchboard', label: 'Switchboard', breadcrumb: 'Silicon Switchboard', icon: Cpu },
  { id: 'governor', label: 'Governor & Benchmarks', breadcrumb: 'Governor & Benchmarks', icon: Activity },
  { id: 'virtualdb', label: 'VirtualDB & Memory', breadcrumb: 'VirtualDB & L3 CAT', icon: Database },
  { id: 'rsi', label: 'RSI & Deep Research', breadcrumb: 'RSI Compiler & Research', icon: Sparkles },
  { id: 'intelligence', label: 'Intelligence & Docs', breadcrumb: 'Decisions & Docs', icon: FileSearch },
  { id: 'raftslab-admin', label: 'RaftSlab Admin', breadcrumb: 'RaftSlab Admin & Security', icon: ShieldCheck },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSectionId>('switchboard');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Memory-only Bearer token (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [fabric, setFabric] = useState<FabricStateResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Inline Auth / First-Run Claim Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [modalEmail, setModalEmail] = useState('admin@vgpu-fabric.local');
  const [modalName, setModalName] = useState('Principal Fabric Admin');
  const [modalPasscode, setModalPasscode] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const refreshFabric = useCallback(async () => {
    try {
      const state = await fetchFabricState(authToken);
      setFabric(state);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach VGPU Fabric OS backend.');
    }
  }, [authToken]);

  useEffect(() => {
    void refreshFabric();
  }, [refreshFabric]);

  const handleAuthChange = useCallback((nextToken: string | null, _session: AuthSessionClient | null) => {
    setAuthToken(nextToken);
  }, []);

  const handleModalAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalBusy(true);
    setModalError(null);
    try {
      const claimRequired = fabric?.auth.claimRequired ?? false;
      const endpoint = claimRequired ? '/api/auth/claim-admin' : '/api/auth/login';
      const body = claimRequired
        ? { email: modalEmail, displayName: modalName, passcode: modalPasscode }
        : { email: modalEmail, passcode: modalPasscode };
      const res = await apiRequest<{ token: string; session: AuthSessionClient }>(
        endpoint,
        { method: 'POST', body: JSON.stringify(body) },
        authToken
      );
      setAuthToken(res.token);
      setModalPasscode('');
      setAuthModalOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const currentNavItem = NAV_ITEMS.find((n) => n.id === activeNav) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Left Sidebar (240px fixed) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          <div className="h-7 w-7 rounded-lg bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 flex items-center justify-center font-mono text-xs font-bold shrink-0">
            V4
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate">
              VGPU Fabric OS
            </p>
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              Day-1 Gravity Runtime
            </p>
          </div>
        </div>

        <nav aria-label="Primary Navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors text-left cursor-pointer ${
                  active
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 dark:text-slate-400 space-y-1">
          <div className="flex justify-between">
            <span>Epoch</span>
            <span className="text-slate-900 dark:text-slate-200 tabular-nums">
              {fabric ? `EP-${fabric.switchboard.registers.CR4}` : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Compiler</span>
            <span className="text-slate-900 dark:text-slate-200 tabular-nums">
              {fabric ? `v${fabric.compilerParams.version}` : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Audit Chain</span>
            <span
              className={
                fabric?.auditChain.valid
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500'
              }
            >
              {fabric ? (fabric.auditChain.valid ? 'Verified' : 'Fault') : '—'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 w-64 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">VGPU Fabric OS</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav aria-label="Mobile Navigation" className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-left cursor-pointer ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Clean Minimalist Top Bar (2-zone: Breadcrumbs left, Theme + Auth right) */}
        <header className="sticky top-0 z-20 h-14 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="font-medium text-slate-800 dark:text-slate-200">VGPU Fabric OS</span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{currentNavItem.breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{darkMode ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (fabric?.auth.session) {
                  setActiveNav('raftslab-admin');
                } else {
                  setAuthModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {fabric?.auth.session
                ? `${fabric.auth.session.role}`
                : fabric?.auth.claimRequired
                  ? 'Claim Admin'
                  : 'Sign In'}
            </button>
          </div>
        </header>

        {/* Active View Surface */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-8 max-w-7xl w-full mx-auto">
          {loadError && (
            <div
              role="alert"
              className="mb-6 rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-300 flex items-center justify-between gap-4"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void refreshFabric()}
                className="rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {!fabric ? (
            <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
              Initializing V3+V4 Unified VGPU Fabric runtime…
            </div>
          ) : (
            <>
              {activeNav === 'switchboard' && (
                <SiliconSwitchboardView
                  fabric={fabric}
                  token={authToken}
                  onRefresh={refreshFabric}
                  onRequireAuth={() => setAuthModalOpen(true)}
                />
              )}
              {activeNav === 'governor' && (
                <GovernorBenchmarksView
                  fabric={fabric}
                  token={authToken}
                  onRefresh={refreshFabric}
                />
              )}
              {activeNav === 'virtualdb' && (
                <VirtualDbMemoryView
                  fabric={fabric}
                  token={authToken}
                  onRefresh={refreshFabric}
                />
              )}
              {activeNav === 'rsi' && (
                <RsiDeepResearchView
                  fabric={fabric}
                  token={authToken}
                  onRefresh={refreshFabric}
                />
              )}
              {activeNav === 'intelligence' && <IntelligenceDocsView token={authToken} />}
              {activeNav === 'raftslab-admin' && (
                <RaftslabAdminDashboard
                  fabric={fabric}
                  token={authToken}
                  onRefresh={refreshFabric}
                  onAuthChange={handleAuthChange}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Inline Sign-In / First-Run Admin Claim Modal */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="auth-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {fabric?.auth.claimRequired ? 'Claim Initial Admin Account' : 'Sign In to VGPU Fabric OS'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Required for E-Stop clearance, encrypted audit export, and RBAC user provisioning.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close authentication modal"
                onClick={() => setAuthModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300"
              >
                {modalError}
              </div>
            )}

            <form onSubmit={handleModalAuthSubmit} className="space-y-3">
              <div>
                <label htmlFor="modal-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Enterprise Email
                </label>
                <input
                  id="modal-email"
                  type="email"
                  required
                  value={modalEmail}
                  onChange={(e) => setModalEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              {fabric?.auth.claimRequired && (
                <div>
                  <label htmlFor="modal-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Display Name
                  </label>
                  <input
                    id="modal-name"
                    type="text"
                    required
                    value={modalName}
                    onChange={(e) => setModalName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div>
                <label htmlFor="modal-passcode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Passcode (&ge;12 chars, upper, lower, digit, symbol)
                </label>
                <input
                  id="modal-passcode"
                  type="password"
                  required
                  minLength={12}
                  value={modalPasscode}
                  onChange={(e) => setModalPasscode(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={modalBusy}
                className="w-full rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {modalBusy
                  ? 'Authenticating...'
                  : fabric?.auth.claimRequired
                    ? 'Claim Admin Account'
                    : 'Sign In'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
