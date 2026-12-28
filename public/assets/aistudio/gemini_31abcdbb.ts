/**
 * Server-Side @google/genai Service Layer (server/gemini.ts)
 * Implements all 6 requested Gemini capabilities strictly server-side with User-Agent: aistudio-build:
 * 1. Decisions API (`gemini-decision-1` via `decisionsAi.decisions.create` with `apiVersion: "v1beta"`)
 * 2. Document & File Analysis (`gemini-4-hydrogen` with inlineData for .pdf, .docx, .xlsx, .pptx)
 * 3. Google Search Grounding (`gemini-4-hydrogen` with `tools: [{ googleSearch: {} }]`)
 * 4. Semantic Search & Similarity Matching (`gemini-embedding-2` via `ai.models.embedContent`)
 * 5. High-Thinking RSI Architectural Optimization (`gemini-4-carbon` with `ThinkingLevel.HIGH`, no maxOutputTokens)
 * 6. Autonomous Deep Research (`deep-research-preview-04-2026` via `ai.interactions.create` + polling)
 */

import { GoogleGenAI, ThinkingLevel } from '@google/genai';

function ensureApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Attach an API key in Settings > Secrets to invoke live AI services.'
    );
  }
  return key;
}

function getStandardClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: ensureApiKey(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getDecisionsClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: ensureApiKey(),
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/PERMISSION_DENIED|403|API_KEY_INVALID|not configured/i.test(raw)) {
    return {
      status: 403,
      message: `${raw} Check your API key (or select a billing-enabled key for paid models) in Settings > Secrets.`,
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota|billing/i.test(raw)) {
    return {
      status: 429,
      message: `${raw} Paid models (Deep Research & Gemini 4 Carbon) require a billing-enabled API key in Settings > Secrets.`,
    };
  }
  return { status: 500, message: raw };
}

/**
 * 1. Gemini Decision 1 (`gemini-decision-1`) via `ai.decisions.create` (zero output tokens)
 */
export async function runPolicyAndRoutingDecision(payload: {
  workloadDescription: string;
  payloadBytes: number;
  trustedOrigin: boolean;
  mutatesState: boolean;
}) {
  const decisionsAi = getDecisionsClient();
  const structuredContext = JSON.stringify(payload);

  const result = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: [{ type: 'text', text: structuredContext }],
    questions: {
      requires_attested_fence: {
        type: 'noul',
        instructions:
          'Does this kernel dispatch require the Attested/Speculative lane with AES-GCM-256 verification and WAL staging before commit?',
        criteria: {
          true_description: 'The request mutates state, originates from an untrusted source, or carries high security impact.',
          false_description: 'Trusted, read-only, cache-pinned deterministic compute eligible for the 12 us Fast Lane.',
        },
      },
      optimal_execution_tier: {
        type: 'choice',
        instructions: 'Which V3+V4 execution tier is the best fit for this workload description and payload size?',
        criteria: {
          cpu_simd_fast_lane: 'Sub-8MB DSP, packet processing, SQL overlay, or branching ray-tracing on cache-colored CPU SIMD.',
          sriov_vulkan_offload: 'Heavy >6.6MB dense matrix compute or 16MB fixed-function 3D rasterization on hardware SR-IOV.',
          moe_weave_megaflux: 'Multi-GPU Mixture-of-Experts or collective-overlapped layer with routing skew.',
          home_cluster_prima: 'Large 32B-70B model inference distributed across memory-constrained consumer cluster nodes.',
          other: 'Does not clearly match any specific V3+V4 execution tier.',
        },
      },
      slo_risk_score: {
        type: 'score',
        instructions: 'Rate the operational SLO & thermal throttling risk of executing this workload without guardrails.',
        criteria: [
          'Minimal risk: bounded latency, deterministic cache footprint.',
          'Moderate risk: potential cache contention or minor jitter under concurrency.',
          'Elevated risk: likely PCIe/NUMA stall or thermal throttling without governor gating.',
          'Critical risk: untrusted mutation or severe SLO breach requiring fenced E-Stop review.',
        ],
      },
    },
  });

  if (!result.answers) {
    throw new Error(
      `Decisions API returned no answers${result.prompt_feedback ? `: ${JSON.stringify(result.prompt_feedback)}` : ''}.`
    );
  }

  return {
    model: 'gemini-decision-1',
    answers: result.answers,
    usage: result.usage,
  };
}

/**
 * 2. Document & File Analysis (`gemini-4-hydrogen`) for .pdf, .docx, .xlsx, .pptx
 */
export async function analyzeUploadedDocument(params: {
  fileName: string;
  mimeType: string;
  base64Data: string;
  question: string;
}) {
  const ai = getStandardClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        {
          text:
            `Analyze the attached enterprise document (${params.fileName}) for the V3+V4 Unified Virtual GPU Control Plane.\n` +
            `User question: ${params.question}\n\n` +
            `Provide:\n1. Executive Summary grounded strictly in the document\n` +
            `2. Extracted Structured Metrics / Hardware Parameters / Compliance Controls (as a clean list)\n` +
            `3. Recommended V3+V4 Governor Routing or Security Posture Actions.`,
        },
      ],
    },
    config: {
      systemInstruction:
        'You are a systems architecture and compliance analyst for the V3+V4 Unified Virtual GPU platform. Ground every claim strictly in the uploaded file.',
    },
  });

  return {
    model: 'gemini-4-hydrogen',
    fileName: params.fileName,
    mimeType: params.mimeType,
    analysis: response.text ?? '',
  };
}

/**
 * 3. Google Search Grounding (`gemini-4-hydrogen` + `tools: [{ googleSearch: {} }]`)
 */
export async function runSearchGroundedQuery(query: string) {
  const ai = getStandardClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: query,
    config: {
      systemInstruction:
        'You are a semiconductor, systems engineering, and cybersecurity researcher. Provide concise, quantitatively grounded technical answers citing verified live web sources.',
      tools: [{ googleSearch: {} }],
    },
  });

  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources = rawChunks
    .filter((c) => c.web?.uri)
    .map((c) => ({
      title: c.web?.title || c.web?.uri || 'Source',
      uri: c.web?.uri || '',
    }));

  return {
    model: 'gemini-4-hydrogen',
    text: response.text ?? '',
    sources,
  };
}

/**
 * 4. Semantic Search & Similarity Matching (`gemini-embedding-2`)
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const ai = getStandardClient();
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-2',
    contents: texts,
  });
  return (result.embeddings ?? []).map((e) => e.values ?? []);
}

/**
 * 5. High-Thinking RSI & Complex Systems Reasoning (`gemini-4-carbon`, ThinkingLevel.HIGH, no maxOutputTokens)
 */
export async function runCarbonHighThinkingRsi(contextPrompt: string) {
  const ai = getStandardClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-carbon',
    contents: contextPrompt,
    config: {
      systemInstruction:
        'You are the Recursive Self-Improvement (RSI) Principal Compiler Architect for the V3+V4 Unified Virtual GPU (siliconEngine.ts + governor.ts + virtualdb). Reason rigorously from first principles (Dark Silicon P=aCV^2f, Tawa aref<T> pipelining, Sollya FMA polynomials, UE5M3 FP4 scaling, Intel CAT L3 cache coloring, Weave/UniEP SM allocation) and recommend concrete, falsifiable compiler parameter improvements.',
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.HIGH,
      },
    },
  });

  return {
    model: 'gemini-4-carbon',
    thinkingLevel: 'HIGH',
    analysis: response.text ?? '',
  };
}

/**
 * 6. Autonomous Deep Research (`deep-research-preview-04-2026` via Interactions API)
 */
export async function startDeepResearch(topic: string) {
  const ai = getStandardClient();
  const interaction = await ai.interactions.create({
    agent: 'deep-research-preview-04-2026',
    input: topic,
    background: true,
    agent_config: {
      type: 'deep-research',
      thinking_summaries: 'auto',
    },
  });

  return {
    interactionId: interaction.id,
    status: interaction.status,
  };
}

export async function pollDeepResearch(interactionId: string) {
  const ai = getStandardClient();
  const result = await ai.interactions.get(interactionId);

  let fullOutput = '';
  const thoughts: string[] = [];
  const searchQueries: string[] = [];

  for (const step of result.steps ?? []) {
    if (step.type === 'model_output') {
      for (const contentPart of step.content ?? []) {
        if (contentPart.type === 'text' && contentPart.text) {
          fullOutput += contentPart.text;
        }
      }
    } else if (step.type === 'thought') {
      const summaryArr = Array.isArray(step.summary) ? step.summary : [];
      const thoughtText = summaryArr
        .map((c) => (c.type === 'text' && c.text ? c.text : ''))
        .join('');
      if (thoughtText) thoughts.push(thoughtText);
    } else if (step.type === 'google_search_call') {
      const queries = (step as { queries?: string[] }).queries;
      if (Array.isArray(queries)) {
        searchQueries.push(...queries);
      }
    }
  }

  return {
    interactionId: result.id,
    status: result.status,
    stepCount: (result.steps ?? []).length,
    thoughts,
    searchQueries,
    report: fullOutput,
    error: (result as { error?: unknown }).error ?? null,
  };
}
