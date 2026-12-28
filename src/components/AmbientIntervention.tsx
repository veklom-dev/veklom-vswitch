import React, { useState } from "react";
import { ShieldAlert, Lock, Ban } from "lucide-react";

export interface AmbientInterventionRequest {
  id: string;
  source: string;
  action: string;
  reason: string;
  requestedAt: string;
}

interface AmbientInterventionProps {
  request?: AmbientInterventionRequest | null;
  onDeny?: (id: string, reason: string) => void;
}

/**
 * Strictly Fail-Closed Ambient Intervention Gate.
 * - Never self-approves interventions from browser state.
 * - Never collects secrets, credentials, or keys in the client UI.
 * - Always displays NOT_VERIFIED until cryptographically attested out-of-band.
 */
export function AmbientIntervention({ request, onDeny }: AmbientInterventionProps) {
  const [deniedIds, setDeniedIds] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>(
    "FAIL-CLOSED: Browser UI cannot self-approve privileged ambient interventions. Verification status remains NOT_VERIFIED until signed via hardware or CLI attestation."
  );

  const activeRequest: AmbientInterventionRequest = request ?? {
    id: "gate-default-01",
    source: "ArbiterOS Escalation Gate",
    action: "Privileged host state mutation",
    reason: "Awaiting out-of-band Ed25519 cryptographic attestation.",
    requestedAt: new Date().toISOString(),
  };

  const isDenied = deniedIds.includes(activeRequest.id);

  const handleFailClosedDeny = () => {
    setDeniedIds((prev) => (prev.includes(activeRequest.id) ? prev : [...prev, activeRequest.id]));
    const denialNote = `DENIED (FAIL-CLOSED): Request ${activeRequest.id} quarantined — NOT_VERIFIED.`;
    setStatusMessage(denialNote);
    onDeny?.(activeRequest.id, denialNote);
  };

  return (
    <section
      data-testid="ambient-intervention-gate"
      className="noc-surface rounded-md p-4 border-amber-500/35 bg-amber-950/10 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-400" />
          <h2 className="text-xs font-mono font-semibold uppercase tracking-wider text-slate-100">
            Ambient Intervention Gate (Fail-Closed)
          </h2>
        </div>
        <span
          data-testid="ambient-verification-badge"
          className="px-2 py-0.5 rounded border border-red-500/40 bg-red-950/40 text-[10px] font-mono font-bold text-red-300 uppercase"
        >
          NOT_VERIFIED
        </span>
      </div>

      <div className="bg-[#06080b] border border-white/10 rounded p-3 space-y-1.5 font-mono text-xs">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-400">SOURCE: {activeRequest.source}</span>
          <span className="text-amber-300">ID: {activeRequest.id}</span>
        </div>
        <div className="text-slate-200">{activeRequest.action}</div>
        <div className="text-[11px] text-slate-400">{activeRequest.reason}</div>
      </div>

      <div className="flex items-start gap-2 bg-[#06080b] border border-amber-500/25 rounded p-2.5 text-[11px] font-mono text-amber-200">
        <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
        <span>{statusMessage}</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[10px] font-mono text-slate-400">
          Browser approval disabled by security policy (fail-closed).
        </span>
        <button
          type="button"
          onClick={handleFailClosedDeny}
          disabled={isDenied}
          className="px-3 py-1.5 rounded bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-mono text-xs uppercase flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
        >
          <Ban className="w-3.5 h-3.5" />
          {isDenied ? "Quarantined (Fail-Closed)" : "Deny & Quarantine"}
        </button>
      </div>
    </section>
  );
}
