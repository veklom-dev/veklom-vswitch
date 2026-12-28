import React, { useState } from 'react';
import { FileText, Scale, Search, Upload } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface IntelligenceDocsViewProps {
  token: string | null;
}

interface DecisionResponse {
  model: string;
  answers: {
    requires_attested_fence?: {
      answer: boolean;
      probability?: number;
      confidence?: number;
    };
    optimal_execution_tier?: {
      answer: string;
      probabilities?: Record<string, number>;
      confidence?: number;
    };
    slo_risk_score?: {
      answer: number;
      confidence?: number;
      probabilities?: number[];
    };
  };
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

interface DocAnalysisResponse {
  model: string;
  fileName: string;
  mimeType: string;
  analysis: string;
}

interface SemanticMatchResponse {
  model: string;
  query: string;
  dimensions: number;
  matches: Array<{
    id: string;
    title: string;
    category: string;
    content: string;
    similarity: number;
  }>;
}

export const IntelligenceDocsView: React.FC<IntelligenceDocsViewProps> = ({ token }) => {
  // 1. Calibrated Decision Engine (gemini-decision-1)
  const [workloadDesc, setWorkloadDesc] = useState(
    'Multi-tenant 256 KB VirtualDB SQL delta overlay write arriving from an external WebMCP agent requiring exact FP64 determinism and instant rollback capability.'
  );
  const [payloadKB, setPayloadKB] = useState(256);
  const [trustedOrigin, setTrustedOrigin] = useState(false);
  const [mutatesState, setMutatesState] = useState(true);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionRes, setDecisionRes] = useState<DecisionResponse | null>(null);
  const [decisionErr, setDecisionErr] = useState<string | null>(null);

  // 2. Enterprise Document Analyzer (gemini-4-hydrogen)
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docQuestion, setDocQuestion] = useState(
    'Extract hardware latency constraints, memory isolation requirements, and compliance controls relevant to V3+V4 Governor routing.'
  );
  const [docBusy, setDocBusy] = useState(false);
  const [docRes, setDocRes] = useState<DocAnalysisResponse | null>(null);
  const [docErr, setDocErr] = useState<string | null>(null);

  // 3. Semantic Architecture Matcher (gemini-embedding-2)
  const [semanticQuery, setSemanticQuery] = useState(
    'How does the fabric prevent L3 cache thrashing and handle Chiplet NUMA latency penalties on 16 MB graphics?'
  );
  const [semanticBusy, setSemanticBusy] = useState(false);
  const [semanticRes, setSemanticRes] = useState<SemanticMatchResponse | null>(null);
  const [semanticErr, setSemanticErr] = useState<string | null>(null);

  const handleRunDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    setDecisionBusy(true);
    setDecisionErr(null);
    try {
      const data = await apiRequest<DecisionResponse>(
        '/api/ai/decision',
        {
          method: 'POST',
          body: JSON.stringify({
            workloadDescription: workloadDesc,
            payloadBytes: Math.max(1, payloadKB) * 1024,
            trustedOrigin,
            mutatesState,
          }),
        },
        token
      );
      setDecisionRes(data);
    } catch (err) {
      setDecisionErr(err instanceof Error ? err.message : 'Decision gate request failed.');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleAnalyzeDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setDocErr('Select a .pdf, .docx, .xlsx, .pptx, .txt, .csv, or .json document first.');
      return;
    }
    setDocBusy(true);
    setDocErr(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('question', docQuestion);
      const data = await apiRequest<DocAnalysisResponse>(
        '/api/ai/analyze-doc',
        { method: 'POST', body: formData },
        token
      );
      setDocRes(data);
    } catch (err) {
      setDocErr(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setDocBusy(false);
    }
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSemanticBusy(true);
    setSemanticErr(null);
    try {
      const data = await apiRequest<SemanticMatchResponse>(
        '/api/ai/semantic-match',
        { method: 'POST', body: JSON.stringify({ query: semanticQuery }) },
        token
      );
      setSemanticRes(data);
    } catch (err) {
      setSemanticErr(err instanceof Error ? err.message : 'Semantic search failed.');
    } finally {
      setSemanticBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 pb-6">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Calibrated Policy Gate · Document Ingestion · Vector Similarity Matching
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Intelligence, Decisions & Document Analysis
        </h1>
      </div>

      {/* Top Row: Calibrated Policy & Routing Gate (gemini-decision-1) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Calibrated Policy & Routing Gate (gemini-decision-1)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Evaluates <code className="font-mono">noul</code> fence requirement, <code className="font-mono">choice</code> execution tier, and 4-point <code className="font-mono">score</code> SLO risk with zero output tokens.
            </p>
          </div>
          <Scale className="h-4 w-4 text-slate-400 shrink-0" />
        </div>

        <form onSubmit={handleRunDecision} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-2">
            <label htmlFor="decision-workload-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Kernel / Workload Specification
            </label>
            <textarea
              id="decision-workload-desc"
              rows={3}
              value={workloadDesc}
              onChange={(e) => setWorkloadDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="decision-payload-kb" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Payload (KB)
                </label>
                <input
                  id="decision-payload-kb"
                  type="number"
                  min={1}
                  max={262144}
                  value={payloadKB}
                  onChange={(e) => setPayloadKB(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex flex-col justify-end gap-1.5 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={trustedOrigin}
                    onChange={(e) => setTrustedOrigin(e.target.checked)}
                    className="rounded accent-slate-900 dark:accent-sky-400"
                  />
                  Trusted Origin
                </label>
                <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mutatesState}
                    onChange={(e) => setMutatesState(e.target.checked)}
                    className="rounded accent-slate-900 dark:accent-sky-400"
                  />
                  Mutates State
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={decisionBusy || !workloadDesc.trim()}
              className="w-full rounded-lg bg-slate-900 dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {decisionBusy ? 'Evaluating Calibrated Decision...' : 'Evaluate with gemini-decision-1'}
            </button>
          </div>
        </form>

        {decisionErr && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
          >
            {decisionErr}
          </div>
        )}

        {decisionRes && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Requires Attested Fence (noul)</p>
              <p className="mt-1.5 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100">
                {decisionRes.answers.requires_attested_fence?.answer ? 'TRUE — Attested Lane' : 'FALSE — Fast Lane'}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                p={((decisionRes.answers.requires_attested_fence?.probability ?? 0) * 100).toFixed(1)}% · conf=
                {((decisionRes.answers.requires_attested_fence?.confidence ?? 0) * 100).toFixed(1)}%
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Optimal Execution Tier (choice)</p>
              <p className="mt-1.5 font-mono text-sm font-semibold text-sky-700 dark:text-sky-400">
                {decisionRes.answers.optimal_execution_tier?.answer ?? '—'}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                confidence {((decisionRes.answers.optimal_execution_tier?.confidence ?? 0) * 100).toFixed(1)}%
              </p>
            </div>

            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">SLO & Thermal Risk (score 0–3)</p>
              <p className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                Level {decisionRes.answers.slo_risk_score?.answer ?? 0} / 3
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                output tokens: {decisionRes.usage?.output_tokens ?? 0} · input: {decisionRes.usage?.input_tokens ?? 0}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Bottom Grid: Enterprise Document Analyzer + Semantic Corpus Matcher */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Enterprise Document & Spec Analyzer (gemini-4-hydrogen) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Enterprise Document & Spec Analyzer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Native <code className="font-mono">.pdf</code>, <code className="font-mono">.docx</code>, <code className="font-mono">.xlsx</code>, <code className="font-mono">.pptx</code> parsing via <code className="font-mono">gemini-4-hydrogen</code>.
              </p>
            </div>
            <FileText className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <form onSubmit={handleAnalyzeDoc} className="space-y-3">
            <div>
              <label htmlFor="doc-file-upload" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Upload Architecture Spec, Benchmark Workbook, or Compliance Matrix
              </label>
              <input
                id="doc-file-upload"
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,.json"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:rounded-md file:border file:border-slate-200 dark:file:border-slate-700 file:bg-slate-50 dark:file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-800 dark:file:text-slate-200 cursor-pointer"
              />
            </div>

            <div>
              <label htmlFor="doc-question" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Extraction Prompt
              </label>
              <textarea
                id="doc-question"
                rows={2}
                value={docQuestion}
                onChange={(e) => setDocQuestion(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={docBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {docBusy ? 'Analyzing Document...' : 'Analyze Uploaded File'}
            </button>
          </form>

          {docErr && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
            >
              {docErr}
            </div>
          )}

          {docRes && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <p className="font-mono text-slate-500 dark:text-slate-400">
                {docRes.fileName} · {docRes.mimeType} · {docRes.model}
              </p>
              <div className="max-h-72 overflow-y-auto rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {docRes.analysis}
              </div>
            </div>
          )}
        </section>

        {/* Semantic Architecture & Incident Matcher (gemini-embedding-2) */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Semantic Architecture & Incident Matcher
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dense cosine-similarity retrieval across the VGPU Fabric corpus via <code className="font-mono">gemini-embedding-2</code>.
              </p>
            </div>
            <Search className="h-4 w-4 text-slate-400 shrink-0" />
          </div>

          <form onSubmit={handleSemanticSearch} className="space-y-3">
            <label htmlFor="semantic-query-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Architectural or Incident Query
            </label>
            <div className="flex gap-2">
              <input
                id="semantic-query-input"
                type="text"
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={semanticBusy || !semanticQuery.trim()}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {semanticBusy ? 'Embedding...' : 'Match Corpus'}
              </button>
            </div>
          </form>

          {semanticErr && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-300"
            >
              {semanticErr}
            </div>
          )}

          {semanticRes && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <p className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {semanticRes.model} · {semanticRes.dimensions}-dim embeddings · {semanticRes.matches.length} ranked entries
              </p>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
                {semanticRes.matches.map((m) => (
                  <div key={m.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 dark:text-slate-100">{m.title}</span>
                      <span className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-400 shrink-0">
                        {(m.similarity * 100).toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{m.category}</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{m.content}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
