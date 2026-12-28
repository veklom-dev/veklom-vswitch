import React, { useEffect, useState, useCallback } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  GitCommit,
  FileCode2,
  Fingerprint,
  CheckCircle2,
  Copy,
  RefreshCw,
  KeyRound,
  Lock,
} from "lucide-react";
import type { DecisionFrame } from "../types";

interface PqcStatusView {
  ready: boolean;
  suite: string;
  standards: string[];
  keyFingerprint: string;
  mlKem768PublicKeyBytes: number;
  mlDsa65PublicKeyBytes: number;
  mlDsa65SignatureBytes: number;
}

interface PqcHandshakeView {
  algorithm: string;
  nistStandard: string;
  verified: boolean;
  publicKeyBytes: number;
  cipherTextBytes: number;
  sharedSecretBytes: number;
  sharedSecretFingerprint: string;
  latencyMs: number;
}

interface PqcMerkleView {
  merkleRoot: string;
  leafCount: number;
  frameLeaves: number;
  runLeaves: number;
  pqcSuite: string;
  contract: string;
}

interface PqcSignView {
  attestation: {
    algorithm: string;
    payloadSha3_512: string;
    mlDsa65SignatureBytes: number;
    keyFingerprint: string;
  };
  verification: {
    valid: boolean;
    mlDsa65Valid: boolean;
    ed25519Valid: boolean;
    digestMatch: boolean;
  };
}

interface GenomeData {
  hash: string;
  layers: Record<string, string>;
  timestamp: string;
}

interface LedgerNode {
  id: string;
  type: string;
  label: string;
  parentId?: string;
  relation: string;
}

interface RunSpinePanelProps {
  frames: DecisionFrame[];
  onVerifyFrame: (frame: DecisionFrame) => Promise<boolean>;
}

export function RunSpinePanel({ frames, onVerifyFrame }: RunSpinePanelProps) {
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});
  const [genome, setGenome] = useState<GenomeData | null>(null);
  const [ledger, setLedger] = useState<LedgerNode[]>([]);
  const [commitLabel, setCommitLabel] = useState("");
  const [committing, setCommitting] = useState(false);
  const [commitReceipt, setCommitReceipt] = useState<string | null>(null);
  const [exportTitle, setExportTitle] = useState<string | null>(null);
  const [exportPayload, setExportPayload] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Live Post-Quantum Cryptography (NIST FIPS 203/204 + VNPAnchor Merkle)
  const [pqcStatus, setPqcStatus] = useState<PqcStatusView | null>(null);
  const [pqcMerkle, setPqcMerkle] = useState<PqcMerkleView | null>(null);
  const [pqcHandshake, setPqcHandshake] = useState<PqcHandshakeView | null>(null);
  const [pqcSignResult, setPqcSignResult] = useState<PqcSignView | null>(null);
  const [pqcBusy, setPqcBusy] = useState<"kem" | "sign" | "merkle" | null>(null);

  const loadPgl = useCallback(async () => {
    try {
      const [gRes, lRes, pqcRes, merkleRes] = await Promise.all([
        fetch("/api/pgl/genome"),
        fetch("/api/pgl/ledger"),
        fetch("/api/pqc/status"),
        fetch("/api/pqc/merkle"),
      ]);
      if (gRes.ok) setGenome(await gRes.json());
      if (lRes.ok) setLedger(await lRes.json());
      if (pqcRes.ok) setPqcStatus(await pqcRes.json());
      if (merkleRes.ok) setPqcMerkle(await merkleRes.json());
    } catch {
      // ignore transient network errors
    }
  }, []);

  const handleRunKemHandshake = async () => {
    setPqcBusy("kem");
    try {
      const res = await fetch("/api/pqc/kem-handshake", { method: "POST" });
      if (res.ok) setPqcHandshake(await res.json());
    } finally {
      setPqcBusy(null);
    }
  };

  const handleRunPqcSign = async () => {
    setPqcBusy("sign");
    try {
      const res = await fetch("/api/pqc/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: {
            merkleRoot: pqcMerkle?.merkleRoot ?? "genesis",
            framesCount: frames.length,
            genomeHash: genome?.hash ?? "unsealed",
            timestamp: new Date().toISOString(),
          },
        }),
      });
      if (res.ok) setPqcSignResult(await res.json());
    } finally {
      setPqcBusy(null);
    }
  };

  const handleRefreshMerkle = async () => {
    setPqcBusy("merkle");
    try {
      const res = await fetch("/api/pqc/merkle");
      if (res.ok) setPqcMerkle(await res.json());
    } finally {
      setPqcBusy(null);
    }
  };

  useEffect(() => {
    loadPgl();
  }, [loadPgl, frames.length]);

  const handleVerify = async (frame: DecisionFrame) => {
    const valid = await onVerifyFrame(frame);
    setVerifiedMap((prev) => ({ ...prev, [frame.frameId]: valid }));
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCommitting(true);
    setCommitReceipt(null);
    try {
      const res = await fetch("/api/pgl/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: commitLabel.trim() || undefined }),
      });
      if (res.ok) {
        const data = await res.json();
        setCommitReceipt(`${data.certificate_id}: ${data.message}`);
        setCommitLabel("");
        await loadPgl();
      }
    } finally {
      setCommitting(false);
    }
  };

  const handleExport = async (kind: "spdx" | "cyclonedx") => {
    const res = await fetch(`/api/pgl/${kind}`);
    if (res.ok) {
      const data = await res.json();
      setExportTitle(kind === "spdx" ? "SPDX 3.0.1 AI-BOM" : "CycloneDX 1.7 SBOM");
      setExportPayload(JSON.stringify(data, null, 2));
      setCopied(false);
    }
  };

  const handleCopyExport = async () => {
    if (!exportPayload) return;
    try {
      await navigator.clipboard.writeText(exportPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard blocked in headless context
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="noc-surface rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-base font-semibold text-slate-100">
            Run Spine · Decision Frames & Project Genome Ledger
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Cryptographically sealed SHA-256 execution proofs linked to the Sovereign AI Genome Merkle DAG.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("spdx")}
            className="px-3 py-1.5 rounded bg-[#06080b] border border-white/15 hover:border-cyan-500/60 text-xs font-mono text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5 text-cyan-400" />
            Export SPDX 3.0.1
          </button>
          <button
            type="button"
            onClick={() => handleExport("cyclonedx")}
            className="px-3 py-1.5 rounded bg-[#06080b] border border-white/15 hover:border-emerald-500/60 text-xs font-mono text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
            Export CycloneDX 1.7
          </button>
        </div>
      </div>

      {/* Export Preview Drawer */}
      {exportPayload && (
        <div className="noc-surface rounded-md p-4 border-cyan-500/30 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-semibold text-cyan-300">{exportTitle}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyExport}
                className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-200 flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                {copied ? "Copied" : "Copy JSON"}
              </button>
              <button
                type="button"
                onClick={() => setExportPayload(null)}
                className="px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] font-mono text-slate-400"
              >
                Close
              </button>
            </div>
          </div>
          <pre className="bg-[#06080b] border border-white/10 rounded p-3 text-[11px] font-mono text-emerald-300 overflow-x-auto custom-scrollbar">
            {exportPayload}
          </pre>
        </div>
      )}

      {/* Post-Quantum Cryptography (NIST FIPS 203/204) & VNPAnchor Merkle Engine */}
      <section
        data-testid="pqc-attestation-panel"
        className="noc-surface rounded-md p-4 border-emerald-500/25 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
              Post-Quantum Cryptography · NIST FIPS 203/204 & VNPAnchor Merkle
            </h2>
          </div>
          <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
            {pqcStatus?.ready ? pqcStatus.suite : "INITIALIZING PQC SUITE"}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 font-mono text-xs">
          <div className="bg-[#06080b] border border-white/10 rounded p-3 space-y-1">
            <div className="text-[10px] text-slate-500 uppercase">ACTIVE PQC KEYRING</div>
            <div className="text-cyan-300 text-[11px] break-all">
              FP: {pqcStatus?.keyFingerprint ?? "…"}
            </div>
            <div className="text-[10px] text-slate-400">
              ML-KEM-768 pk={pqcStatus?.mlKem768PublicKeyBytes ?? 1184}B · ML-DSA-65 pk={pqcStatus?.mlDsa65PublicKeyBytes ?? 1952}B · sig={pqcStatus?.mlDsa65SignatureBytes ?? 3309}B
            </div>
          </div>

          <div className="bg-[#06080b] border border-white/10 rounded p-3 space-y-1 lg:col-span-2">
            <div className="flex items-center justify-between text-[10px] text-slate-500 uppercase">
              <span>VNPANCHOR.SOL MERKLE ROOT (BYTES32)</span>
              <span className="text-emerald-400">
                {pqcMerkle ? `${pqcMerkle.leafCount} LEAVES` : "0 LEAVES"}
              </span>
            </div>
            <div data-testid="pqc-merkle-root" className="text-emerald-300 text-[11px] break-all">
              {pqcMerkle?.merkleRoot ?? "Computing..."}
            </div>
            <div className="text-[10px] text-slate-400">
              Contract: {pqcMerkle?.contract ?? "contracts/VNPAnchor.sol"} · Frames: {pqcMerkle?.frameLeaves ?? 0} · Autonomous Runs: {pqcMerkle?.runLeaves ?? 0}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pqcBusy !== null}
            onClick={handleRunKemHandshake}
            className="px-3 py-1.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 font-mono text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            <Lock className="w-3.5 h-3.5" />
            {pqcBusy === "kem" ? "Running ML-KEM-768..." : "Run ML-KEM-768 Handshake"}
          </button>
          <button
            type="button"
            disabled={pqcBusy !== null}
            onClick={handleRunPqcSign}
            className="px-3 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-200 font-mono text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {pqcBusy === "sign" ? "Signing ML-DSA-65..." : "Sign & Verify ML-DSA-65 Proof"}
          </button>
          <button
            type="button"
            disabled={pqcBusy !== null}
            onClick={handleRefreshMerkle}
            className="px-3 py-1.5 rounded bg-[#06080b] border border-white/15 hover:border-white/30 text-slate-300 font-mono text-xs flex items-center gap-1.5 disabled:opacity-40"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Merkle Root
          </button>
        </div>

        {(pqcHandshake || pqcSignResult) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 font-mono text-[11px]">
            {pqcHandshake && (
              <div
                data-testid="pqc-kem-result"
                className="bg-[#06080b] border border-cyan-500/30 rounded p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-cyan-300 font-semibold">
                    {pqcHandshake.algorithm} ({pqcHandshake.nistStandard})
                  </span>
                  <span className="text-emerald-400 font-bold">
                    {pqcHandshake.verified ? "SHARED SECRET VERIFIED" : "FAILED"} ({pqcHandshake.latencyMs}ms)
                  </span>
                </div>
                <div className="text-slate-400">
                  ct={pqcHandshake.cipherTextBytes}B · ss={pqcHandshake.sharedSecretBytes}B · SHA3-FP: {pqcHandshake.sharedSecretFingerprint}
                </div>
              </div>
            )}

            {pqcSignResult && (
              <div
                data-testid="pqc-dsa-result"
                className="bg-[#06080b] border border-emerald-500/30 rounded p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="text-emerald-300 font-semibold">
                    {pqcSignResult.attestation.algorithm}
                  </span>
                  <span className="text-emerald-400 font-bold">
                    {pqcSignResult.verification.valid ? "DUAL SIG VALID" : "INVALID"}
                  </span>
                </div>
                <div className="text-slate-400">
                  ML-DSA-65 ({pqcSignResult.attestation.mlDsa65SignatureBytes}B): {String(pqcSignResult.verification.mlDsa65Valid)} · Ed25519: {String(pqcSignResult.verification.ed25519Valid)} · SHA3-512: {pqcSignResult.attestation.payloadSha3_512.slice(0, 20)}…
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Main Grid: Decision Frames (Left) + PGL Genome & Merkle Lineage (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Sealed Decision Frames */}
        <section className="xl:col-span-7 noc-surface rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Fingerprint className="w-4 h-4 text-amber-400" />
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                Sealed Decision Frames ({frames.length})
              </h2>
            </div>
            <span className="text-[11px] font-mono text-slate-500">Non-Repudiation SHA-256</span>
          </div>

          {frames.length === 0 ? (
            <div className="bg-[#06080b] border border-white/10 rounded p-6 text-center space-y-1">
              <p className="text-xs font-mono text-slate-300">No Decision Frames sealed yet.</p>
              <p className="text-[11px] text-slate-500">
                Dispatch an allowed intent in Swarm Map or compile & seal a frame in Council Matrix.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[540px] overflow-y-auto custom-scrollbar pr-1">
              {frames.map((frame) => {
                const status = verifiedMap[frame.frameId];
                return (
                  <div
                    key={frame.frameId}
                    className="bg-[#06080b] border border-white/10 rounded-md p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-amber-400">
                          {frame.frameId.slice(0, 8)}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">
                          Agent #{frame.agentId}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-mono">
                          {frame.sekedScores.state}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {status !== undefined && (
                          <span
                            className={`text-[11px] font-mono font-semibold flex items-center gap-1 ${
                              status ? "text-emerald-400" : "text-red-400"
                            }`}
                          >
                            {status ? (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            ) : (
                              <ShieldAlert className="w-3.5 h-3.5" />
                            )}
                            {status ? "VERIFIED" : "TAMPERED"}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleVerify(frame)}
                          className="px-2.5 py-1 rounded bg-white/5 hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-500/40 text-[11px] font-mono text-slate-200 whitespace-nowrap"
                        >
                          Verify Hash
                        </button>
                      </div>
                    </div>

                    <div className="text-xs text-slate-200 break-words">{frame.prompt}</div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] font-mono text-slate-400 pt-1 border-t border-white/5">
                      <div className="truncate">
                        SHA-256: <span className="text-slate-300">{frame.sha256Hash}</span>
                      </div>
                      <div className="truncate">
                        PROOF: <span className="text-emerald-400">{frame.nonRepudiationProof}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Sovereign AI Genome DNA + Merkle DAG Lineage */}
        <section className="xl:col-span-5 space-y-4">
          <div className="noc-surface rounded-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
                Sovereign AI Genome DNA
              </h2>
              <button
                type="button"
                aria-label="Refresh genome ledger"
                onClick={loadPgl}
                className="p-1 text-slate-400 hover:text-slate-100 rounded"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="bg-[#06080b] border border-cyan-500/25 rounded p-3 flex items-center justify-between">
              <span className="text-[11px] font-mono text-slate-400">ACTIVE GENOME HASH</span>
              <span className="text-sm font-mono font-bold text-cyan-400">
                {genome?.hash ?? "loading..."}
              </span>
            </div>

            {genome && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {Object.entries(genome.layers).map(([key, value]) => (
                  <div
                    key={key}
                    className="bg-[#06080b] border border-white/10 rounded p-2.5 text-[11px] font-mono"
                  >
                    <div className="text-[10px] uppercase text-slate-500">{key}</div>
                    <div className="text-slate-200 mt-0.5 break-words">{value}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Constitutional Commit Form */}
            <form onSubmit={handleCommit} className="pt-2 border-t border-white/10 space-y-2">
              <label
                htmlFor="pgl-commit-label"
                className="block text-[10px] font-mono uppercase tracking-wider text-slate-400"
              >
                COMMIT CONSTITUTIONAL WRITE (ED25519 BIRTH CERTIFICATE)
              </label>
              <div className="flex gap-2">
                <input
                  id="pgl-commit-label"
                  type="text"
                  value={commitLabel}
                  onChange={(e) => setCommitLabel(e.target.value)}
                  placeholder="Optional checkpoint label..."
                  className="flex-1 bg-[#06080b] border border-white/15 rounded px-2.5 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="submit"
                  disabled={committing}
                  className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-semibold whitespace-nowrap flex items-center gap-1.5 disabled:opacity-50"
                >
                  <GitCommit className="w-3.5 h-3.5" />
                  {committing ? "Signing..." : "Commit"}
                </button>
              </div>
              {commitReceipt && (
                <div className="text-[11px] font-mono text-emerald-300 bg-emerald-950/30 border border-emerald-500/30 rounded p-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{commitReceipt}</span>
                </div>
              )}
            </form>
          </div>

          {/* Merkle Lineage Chain */}
          <div className="noc-surface rounded-md p-4 space-y-2.5">
            <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-200">
              Lineage Merkle DAG ({ledger.length} Nodes)
            </h2>
            <div className="space-y-2 max-h-[260px] overflow-y-auto custom-scrollbar pr-1">
              {ledger.map((node) => (
                <div
                  key={node.id}
                  className="bg-[#06080b] border border-white/10 rounded px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono"
                >
                  <div className="min-w-0">
                    <div className="text-slate-200 truncate">{node.label}</div>
                    <div className="text-[10px] text-slate-500">
                      {node.id}
                      {node.parentId ? ` ← ${node.parentId}` : ""}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 ${
                      node.type === "output"
                        ? "bg-amber-500/15 text-amber-300"
                        : "bg-cyan-500/15 text-cyan-300"
                    }`}
                  >
                    {node.relation}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
