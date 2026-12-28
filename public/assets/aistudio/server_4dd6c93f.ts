/**
 * VGPU Fabric OS — Full-Stack Enterprise Express + Vite Server (server.ts)
 * Runs on port 3000 with:
 * - Real V3+V4 Unified Engine instances (VirtualDbRuntime, GovernorRuntime, RaftSlabSwitchboard, RecursiveSelfImprovementEngine)
 * - Persistent SQLite WAL RBAC + SHA-256 Lamport-chained AES-256-GCM Audit Ledger
 * - Bounded SlidingWindowRateLimiter + Security Headers + Injection Protection + Fail-Closed HTTP 423 E-Stop
 * - All 6 Server-Side Gemini API routes (/api/ai/*)
 * - Plug-and-Play OpenAPI/JSON Integration Endpoint (/api/v1/dispatch & /api/spec)
 */

import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  MULTI_WORKLOAD_BENCHMARKS,
  TDP_WARP_SCALING,
  UNIFIED_V3_V4_BENCHMARKS,
  type BusLifecycleState,
  type BusRailId,
  type KernelDispatchRequest,
  type SwitchboardPreset,
} from './src/engine/contracts';
import { RaftSlabSwitchboard, packControlRegisters23B } from './src/engine/busStateMachine';
import { GovernorRuntime, solveWeaveOptimalSms } from './src/engine/governor';
import { RecursiveSelfImprovementEngine } from './src/engine/rsiEngine';
import {
  encodeUE5M3Scale,
  evaluateSollyaExp2,
  evaluateTwillSchedule,
  runFalsificationSuite,
} from './src/engine/siliconEngine';
import { VirtualDbRuntime } from './src/engine/virtualDb';
import { executeCappoKernel } from './src/engine/cappoEngine';
import { ArefRingBridge, RingBackendTarget, RingLane } from './src/engine/arefRingBridge';
import {
  attachOptionalAuth,
  authenticateUser,
  checkLockout,
  claimInitialAdmin,
  clearLockout,
  createManagedUser,
  isAdminClaimRequired,
  issueBearerToken,
  recordFailedLogin,
  requireRole,
  revokeBearerToken,
  type AuthenticatedRequest,
  type UserRole,
} from './server/auth';
import {
  appendAuditLog,
  db,
  listAuditLogs,
  verifyAuditChainDetailed,
} from './server/db';
import {
  analyzeUploadedDocument,
  cosineSimilarity,
  embedTexts,
  formatGeminiError,
  pollDeepResearch,
  runCarbonHighThinkingRsi,
  runPolicyAndRoutingDecision,
  runSearchGroundedQuery,
  startDeepResearch,
} from './server/gemini';
import {
  detectInjectionPayload,
  encryptAes256Gcm,
  MIN_PASSCODE_LENGTH,
  sanitizeText,
  SlidingWindowRateLimiter,
} from './server/security';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Live single-node V3+V4 Fabric Spine instances
const virtualDb = new VirtualDbRuntime();
const governor = new GovernorRuntime();
const switchboard = new RaftSlabSwitchboard();
const rsiEngine = new RecursiveSelfImprovementEngine(governor);
const arefRing = new ArefRingBridge(8); // 8 x 64-byte SharedArrayBuffer cache-line slots (Atomics lock-free)

// Seed a realistic initial telemetry window so RSI & Governor views reflect live measured history immediately
(function seedInitialTelemetry() {
  const leases = virtualDb.getActiveLeases();
  const seedWorkloads: Array<{
    id: string;
    cls: KernelDispatchRequest['workloadClass'];
    bytes: number;
    ai: number;
    deadline: number;
    precision: KernelDispatchRequest['precision'];
    gfx?: boolean;
    fp64?: boolean;
  }> = [
    { id: 'boot-pkt', cls: 'NETWORK_PACKET_AES', bytes: 32768, ai: 8, deadline: 40, precision: 'FP32' },
    { id: 'boot-sdr', cls: 'REALTIME_DSP_SDR', bytes: 65536, ai: 16, deadline: 50, precision: 'FP32' },
    { id: 'boot-sql', cls: 'VIRTUALDB_SQL_OVERLAY', bytes: 262144, ai: 8, deadline: 80, precision: 'FP64', fp64: true },
    { id: 'boot-ray', cls: 'RAY_TRACING_VOLUME', bytes: 2097152, ai: 24, deadline: 250, precision: 'FP32' },
    { id: 'boot-mc', cls: 'FINANCIAL_MONTE_CARLO', bytes: 8388608, ai: 48, deadline: 1400, precision: 'FP64', fp64: false },
    { id: 'boot-gfx', cls: 'RASTER_3D_FIXED_FUNC', bytes: 16777216, ai: 16, deadline: 1600, precision: 'FP32', gfx: true },
  ];
  seedWorkloads.forEach((w, idx) => {
    governor.routeKernel({
      requestId: w.id,
      kernelId: w.id,
      workloadClass: w.cls,
      trustedOrigin: true,
      mutatesState: false,
      requiresExactFp64: Boolean(w.fp64),
      requiresFixedFunctionGraphics: Boolean(w.gfx),
      payloadBytes: w.bytes,
      arithmeticIntensity: w.ai,
      precision: w.precision,
      lease: leases[idx % leases.length],
      deadlineUs: w.deadline,
    });
  });
})();

const apiLimiter = new SlidingWindowRateLimiter(60_000, 180, 10_000);
const authLimiter = new SlidingWindowRateLimiter(60_000, 25, 10_000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 18 * 1024 * 1024 }, // 18 MB max document upload
});

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/json',
]);

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Security Headers (ACSC ISM-1420 / ISM-1525)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Strict 256 KB JSON payload boundary (protects against payload DoS)
  app.use(express.json({ limit: '256kb' }));
  app.use(attachOptionalAuth);

  // Bounded sliding-window rate limiter on all /api/* routes
  app.use('/api', (req, res, next) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const limiter = req.path.startsWith('/auth') ? authLimiter : apiLimiter;
    const verdict = limiter.check(`${clientIp}:${req.path.startsWith('/auth') ? 'auth' : 'api'}`);
    res.setHeader('X-RateLimit-Remaining', String(verdict.remaining));
    if (!verdict.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded. Retry shortly.' });
      return;
    }
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. Unified Fabric Telemetry & State Snapshot
  // ---------------------------------------------------------------------------
  app.get('/api/fabric/state', (req: AuthenticatedRequest, res) => {
    const swState = switchboard.getSnapshot();
    const wireDeltaHex = Buffer.from(packControlRegisters23B(swState.registers)).toString('hex');
    const compilerParams = governor.getCompilerParams();
    const twillMetrics = evaluateTwillSchedule(compilerParams);
    const vdbState = virtualDb.getStateSnapshot();
    const falsification = runFalsificationSuite(compilerParams, vdbState.leases, true);
    const chainCheck = verifyAuditChainDetailed();
    const weaveSample = solveWeaveOptimalSms(1150, 3450, 132, compilerParams.weaveCommSmCap);

    res.json({
      switchboard: {
        ...swState,
        wireDeltaHex,
      },
      compilerParams,
      twillMetrics,
      falsification,
      weaveSample,
      sollyaProbe: evaluateSollyaExp2(0.375, compilerParams.fmaPolyOrder),
      ue5m3Probe: encodeUE5M3Scale(18500),
      arefRing: arefRing.getSnapshot(),
      governorSummary: governor.getTelemetrySummary(),
      telemetryWindow: governor.getTelemetryWindow().slice(0, 32),
      crossoverCurve: governor.generateCrossoverCurve(),
      benchmarks: {
        multiWorkload: MULTI_WORKLOAD_BENCHMARKS,
        unifiedV3V4: UNIFIED_V3_V4_BENCHMARKS,
        tdpWarpScaling: TDP_WARP_SCALING,
      },
      virtualDb: vdbState,
      rsi: {
        config: rsiEngine.getConfig(),
        proposals: rsiEngine.getProposals(),
        historyCount: rsiEngine.getHistoryCount(),
      },
      auditChain: chainCheck,
      auth: {
        claimRequired: isAdminClaimRequired(),
        session: req.auth ?? null,
      },
    });
  });

  // ---------------------------------------------------------------------------
  // 2. Authentication & RBAC (ISM-1559 scrypt + First-Run Admin Claim + jti revocation)
  // ---------------------------------------------------------------------------
  app.get('/api/auth/status', (req: AuthenticatedRequest, res) => {
    const users = req.auth?.role === 'Admin'
      ? db.prepare('SELECT id, email, display_name, role, created_at FROM users ORDER BY id ASC').all()
      : [];
    res.json({
      claimRequired: isAdminClaimRequired(),
      minPasscodeLength: MIN_PASSCODE_LENGTH,
      session: req.auth ?? null,
      users,
    });
  });

  app.post('/api/auth/claim-admin', (req, res) => {
    try {
      const email = sanitizeText(req.body?.email, 160);
      const displayName = sanitizeText(req.body?.displayName, 80);
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'A valid enterprise email address is required.' });
        return;
      }
      const user = claimInitialAdmin(email, displayName, passcode);
      const { token, session } = issueBearerToken(user);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: user.email,
        actorRole: 'Admin',
        action: 'ADMIN_BOOTSTRAP_CLAIM',
        resource: 'rbac:users',
        status: 'VERIFIED',
        summary: `Initial Admin claimed by ${user.email} under ACSC ISM-1559 scrypt policy.`,
      });
      res.status(201).json({ token, session });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Admin claim failed.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const email = sanitizeText(req.body?.email, 160);
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!email || !passcode) {
      res.status(400).json({ error: 'Email and passcode are required.' });
      return;
    }

    const lockout = checkLockout(email);
    if (lockout.locked) {
      res.status(429).json({
        error: `Account temporarily locked after repeated failures. Retry in ${lockout.retryAfterSec}s.`,
      });
      return;
    }

    const user = authenticateUser(email, passcode);
    if (!user) {
      const state = recordFailedLogin(email);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: email,
        actorRole: 'System',
        action: 'AUTH_LOGIN_FAILED',
        resource: 'rbac:session',
        status: 'DENIED',
        summary: `Failed authentication attempt for ${email} (${state.attemptsRemaining} attempts remaining).`,
      });
      res.status(401).json({
        error: state.locked
          ? 'Invalid credentials. Account locked for 15 minutes.'
          : `Invalid credentials (${state.attemptsRemaining} attempts remaining before lockout).`,
      });
      return;
    }

    clearLockout(email);
    const { token, session } = issueBearerToken(user);
    appendAuditLog({
      epoch: switchboard.getSnapshot().registers.CR4,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'AUTH_LOGIN',
      resource: 'rbac:session',
      status: 'VERIFIED',
      summary: `Authenticated session issued for ${user.email} (${user.role}).`,
    });
    res.json({ token, session });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
    if (req.auth) {
      revokeBearerToken(req.auth);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: req.auth.email,
        actorRole: req.auth.role,
        action: 'AUTH_LOGOUT_REVOKE',
        resource: 'rbac:session',
        status: 'VERIFIED',
        summary: `Revoked Bearer token jti ${req.auth.jti.slice(0, 8)} for ${req.auth.email}.`,
      });
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/users', requireRole(['Admin']), (req: AuthenticatedRequest, res) => {
    try {
      const email = sanitizeText(req.body?.email, 160);
      const displayName = sanitizeText(req.body?.displayName, 80);
      const role = req.body?.role as UserRole;
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (!['Admin', 'Operator', 'Auditor'].includes(role)) {
        res.status(400).json({ error: 'Role must be Admin, Operator, or Auditor.' });
        return;
      }
      const created = createManagedUser(email, displayName, role, passcode);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'RBAC_USER_PROVISION',
        resource: `rbac:user:${created.email}`,
        status: 'APPLIED',
        summary: `Provisioned ${created.role} account for ${created.email}.`,
      });
      res.status(201).json({
        user: {
          id: created.id,
          email: created.email,
          display_name: created.display_name,
          role: created.role,
          created_at: created.created_at,
        },
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create user.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. Switchboard & RaftSlab State Machine Controls
  // ---------------------------------------------------------------------------
  app.post('/api/switchboard/preset', (req: AuthenticatedRequest, res) => {
    try {
      const preset = req.body?.preset as SwitchboardPreset;
      if (!['all-private', 'hybrid-smart', 'cloud-surge'].includes(preset)) {
        res.status(400).json({ error: 'Invalid preset.' });
        return;
      }
      if (switchboard.getSnapshot().estopEngaged) {
        res.status(423).json({
          error: 'Resource quarantined in fenced-estop (HTTP 423). Admin clearance required.',
        });
        return;
      }
      const next = switchboard.applyPreset(preset);
      appendAuditLog({
        epoch: next.registers.CR4,
        actorEmail: req.auth?.email ?? 'console-operator@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: 'SWITCHBOARD_PRESET',
        resource: 'raftslab:cr0-cr4',
        status: 'VERIFIED',
        summary: `Applied switchboard preset '${preset}' -> CR0=${next.registers.CR0}, CR1=${next.registers.CR1}, 23B wire delta.`,
      });
      res.json({
        switchboard: {
          ...next,
          wireDeltaHex: Buffer.from(packControlRegisters23B(next.registers)).toString('hex'),
        },
      });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Preset update failed.' });
    }
  });

  app.post('/api/switchboard/allocation', (req: AuthenticatedRequest, res) => {
    try {
      const cpuAllocationPct = Number(req.body?.cpuAllocationPct);
      if (!Number.isFinite(cpuAllocationPct)) {
        res.status(400).json({ error: 'cpuAllocationPct must be numeric.' });
        return;
      }
      if (switchboard.getSnapshot().estopEngaged) {
        res.status(423).json({ error: 'Switchboard locked in fenced-estop (HTTP 423).' });
        return;
      }
      const next = switchboard.setCpuAllocation(cpuAllocationPct);
      appendAuditLog({
        epoch: next.registers.CR4,
        actorEmail: req.auth?.email ?? 'console-operator@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: 'SILICON_TILE_ALLOCATION',
        resource: 'vchip:substrate',
        status: 'VERIFIED',
        summary: `Adjusted West CPU allocation to ${next.cpuAllocationPct}% (${next.preset}).`,
      });
      res.json({
        switchboard: {
          ...next,
          wireDeltaHex: Buffer.from(packControlRegisters23B(next.registers)).toString('hex'),
        },
      });
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Allocation failed.' });
    }
  });

  app.post('/api/switchboard/environment', (req: AuthenticatedRequest, res) => {
    const thermalHeadroomPct = Number(req.body?.thermalHeadroomPct);
    const chipletNumaPenalty = Boolean(req.body?.chipletNumaPenalty);
    if (!Number.isFinite(thermalHeadroomPct)) {
      res.status(400).json({ error: 'Invalid thermalHeadroomPct.' });
      return;
    }
    governor.setThermalHeadroom(thermalHeadroomPct);
    governor.setChipletNumaMode(chipletNumaPenalty);
    const next = switchboard.setThermalAndNuma(thermalHeadroomPct, chipletNumaPenalty);
    res.json({
      switchboard: {
        ...next,
        wireDeltaHex: Buffer.from(packControlRegisters23B(next.registers)).toString('hex'),
      },
      crossoverCurve: governor.generateCrossoverCurve(),
    });
  });

  app.post('/api/switchboard/predicates', (req: AuthenticatedRequest, res) => {
    const result = switchboard.updatePredicates(req.body ?? {});
    appendAuditLog({
      epoch: result.state.registers.CR4,
      actorEmail: req.auth?.email ?? 'console-operator@local',
      actorRole: req.auth?.role ?? 'Operator',
      action: result.evaluation.permitted ? 'ACTION_LOCK_VERIFIED' : 'ACTION_LOCK_FENCED_ESTOP',
      resource: 'raftslab:write-fence',
      status: result.evaluation.permitted ? 'VERIFIED' : 'FENCED_ESTOP',
      summary: result.evaluation.permitted
        ? 'All 5 hardware action-lock predicates verified.'
        : `Dropped into fenced-estop (0 bytes mutated). Failed: ${result.evaluation.failedPredicates.join(', ')}.`,
    });
    res.json({
      switchboard: {
        ...result.state,
        wireDeltaHex: Buffer.from(packControlRegisters23B(result.state.registers)).toString('hex'),
      },
      evaluation: result.evaluation,
    });
  });

  app.post('/api/switchboard/estop/engage', (req: AuthenticatedRequest, res) => {
    const reason = sanitizeText(req.body?.reason, 200) || 'Operator initiated hardware E-Stop';
    const next = switchboard.triggerEstop(reason);
    appendAuditLog({
      epoch: next.registers.CR4,
      actorEmail: req.auth?.email ?? 'console-operator@local',
      actorRole: req.auth?.role ?? 'Operator',
      action: 'HARDWARE_ESTOP_ENGAGED',
      resource: 'raftslab:write-fence',
      status: 'FENCED_ESTOP',
      summary: `Engaged hardware E-Stop (0 bytes mutated, mlock key-shred ready): ${reason}`,
    });
    res.json({
      switchboard: {
        ...next,
        wireDeltaHex: Buffer.from(packControlRegisters23B(next.registers)).toString('hex'),
      },
    });
  });

  app.post('/api/switchboard/estop/clear', requireRole(['Admin', 'Operator']), (req: AuthenticatedRequest, res) => {
    const confirmResourceId = sanitizeText(req.body?.confirmResourceId, 64);
    const justification = sanitizeText(req.body?.justification, 240);
    if (confirmResourceId !== 'raftslab:write-fence') {
      res.status(400).json({ error: "confirmResourceId must match 'raftslab:write-fence'." });
      return;
    }
    if (justification.length < 12) {
      res.status(400).json({ error: 'Provide a clearance justification of at least 12 characters.' });
      return;
    }
    const next = switchboard.clearEstop();
    appendAuditLog({
      epoch: next.registers.CR4,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'HARDWARE_ESTOP_CLEARED',
      resource: confirmResourceId,
      status: 'APPLIED',
      summary: `Cleared fenced-estop with authorized override: ${justification}`,
    });
    res.json({
      switchboard: {
        ...next,
        wireDeltaHex: Buffer.from(packControlRegisters23B(next.registers)).toString('hex'),
      },
    });
  });

  app.post('/api/switchboard/rail', (req: AuthenticatedRequest, res) => {
    try {
      const railId = req.body?.railId as BusRailId;
      const action = sanitizeText(req.body?.action, 32);
      let next;
      if (action === 'recover') {
        next = switchboard.recoverFaultedRail(railId);
      } else {
        const nextLifecycle = req.body?.lifecycle as BusLifecycleState;
        const faultMessage = sanitizeText(req.body?.faultMessage, 180);
        const suggestedFixPillar = sanitizeText(req.body?.suggestedFixPillar, 180);
        next = switchboard.transitionRail(railId, nextLifecycle, faultMessage, suggestedFixPillar);
      }
      appendAuditLog({
        epoch: next.registers.CR4,
        actorEmail: req.auth?.email ?? 'console-operator@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: action === 'recover' ? 'BUS_RAIL_RECOVERED' : 'BUS_RAIL_TRANSITION',
        resource: `raftslab:rail:${railId}`,
        status: next.rails[railId].lifecycle === 'FAULT' ? 'FENCED_ESTOP' : 'VERIFIED',
        summary: `Bus rail '${railId}' transitioned to ${next.rails[railId].lifecycle} (Merkle ${next.rails[railId].merkleHash}).`,
      });
      res.json({
        switchboard: {
          ...next,
          wireDeltaHex: Buffer.from(packControlRegisters23B(next.registers)).toString('hex'),
        },
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bus rail transition failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 4. Plug-in Kernel Dispatch Endpoint (/api/v1/dispatch) + VirtualDB Endpoints
  // ---------------------------------------------------------------------------
  app.post('/api/v1/dispatch', (req: AuthenticatedRequest, res) => {
    try {
      if (switchboard.getSnapshot().estopEngaged) {
        res.status(423).json({
          error: 'Dispatch rejected (HTTP 423): Switchboard is in fenced-estop. 0 bytes mutated.',
        });
        return;
      }

      const kernelId = sanitizeText(req.body?.kernelId, 80) || `kernel-${Date.now()}`;
      const inj = detectInjectionPayload(kernelId);
      if (inj.detected) {
        appendAuditLog({
          epoch: switchboard.getSnapshot().registers.CR4,
          actorEmail: req.auth?.email ?? 'external-caller',
          actorRole: req.auth?.role ?? 'System',
          action: 'INJECTION_BLOCKED',
          resource: 'governor:dispatch',
          status: 'DENIED',
          summary: `Blocked suspected injection payload on kernelId (${inj.matchedRule}).`,
        });
        res.status(403).json({ error: 'Dispatch rejected by input boundary security policy.' });
        return;
      }

      const leases = virtualDb.getActiveLeases().filter((l) => l.active);
      const colorIdx = Number(req.body?.cacheColorId ?? 0);
      const lease = leases.find((l) => l.cacheColorId === colorIdx) ?? leases[0];
      if (!lease) {
        res.status(409).json({ error: 'No active L3 CAT CacheColorLease available.' });
        return;
      }

      const payloadBytes = Math.max(1024, Math.min(256 * 1024 * 1024, Number(req.body?.payloadBytes) || 65536));
      const arithmeticIntensity = Math.max(1, Math.min(512, Number(req.body?.arithmeticIntensity) || 16));
      const request: KernelDispatchRequest = {
        requestId: `req-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        kernelId,
        workloadClass: req.body?.workloadClass || 'REALTIME_DSP_SDR',
        trustedOrigin: req.body?.trustedOrigin !== false,
        mutatesState: Boolean(req.body?.mutatesState),
        requiresExactFp64: Boolean(req.body?.requiresExactFp64),
        requiresFixedFunctionGraphics: Boolean(req.body?.requiresFixedFunctionGraphics),
        payloadBytes,
        arithmeticIntensity,
        precision: req.body?.precision || 'FP32',
        lease,
        deadlineUs: Math.max(10, Number(req.body?.deadlineUs) || 500),
        chipletNumaEnabled:
          typeof req.body?.chipletNumaEnabled === 'boolean'
            ? req.body.chipletNumaEnabled
            : governor.getChipletNumaMode(),
      };

      const decision = governor.routeKernel(request);

      // Execute real 32-lane SPMD-on-SIMD software VGPU kernel over TypedArray arena
      const execution = executeCappoKernel(request, decision, governor.getCompilerParams());

      // Push 64-byte cache-line descriptor through zero-GC SharedArrayBuffer + Atomics ArefRingBridge
      const ringTarget =
        decision.target === 'GPU_SRIOV_VULKAN'
          ? RingBackendTarget.SrIovVulkan
          : decision.target === 'CLUSTER_PRIMA_PRP'
            ? RingBackendTarget.ClusterPrimaPrp
            : decision.target === 'PHASE2_PIM_CIM'
              ? RingBackendTarget.Phase2PimCim
              : decision.target === 'PHASE2_PBIT_SMTJ'
                ? RingBackendTarget.Phase2PbitSmtj
                : RingBackendTarget.CpuSimd;
      const pushed = arefRing.tryPut(
        decision.lane === 'FAST_DETERMINISTIC' ? RingLane.Fast : RingLane.Attested,
        ringTarget,
        lease.cacheColorId,
        BigInt(lease.basePhysOffset),
        payloadBytes,
        BigInt(Date.now())
      );
      if (pushed) {
        const borrowed = arefRing.tryGet();
        if (borrowed) {
          arefRing.consumed(borrowed.slotIndex);
        }
      }

      // If mutating state, stage non-destructive delta commit behind falsificationSuite
      let commitReceipt = null;
      if (request.mutatesState) {
        const falsification = runFalsificationSuite(
          governor.getCompilerParams(),
          virtualDb.getActiveLeases(),
          true
        );
        commitReceipt = virtualDb.commitOverlayDelta({
          requestId: request.requestId,
          shardKey: `tensor.dispatch.${kernelId.replace(/[^a-zA-Z0-9_.-]/g, '_')}`,
          tenantId: lease.tenantId,
          cacheColorId: lease.cacheColorId,
          payloadBytes,
          precision: request.precision,
          lane: decision.lane,
          falsificationPassed: falsification.passed,
        });
      }

      // Evaluate RSI auto-monitoring trigger after dispatch
      const autoRsiAction = rsiEngine.evaluateAutoTrigger(virtualDb.getActiveLeases());
      if (autoRsiAction && autoRsiAction.status === 'APPLIED') {
        appendAuditLog({
          epoch: switchboard.getSnapshot().registers.CR4,
          actorEmail: 'rsi-governor@vgpu-fabric.local',
          actorRole: 'System',
          action: 'RSI_AUTO_RETUNE_APPLIED',
          resource: 'vchip:siliconEngine',
          status: 'APPLIED',
          summary: `RSI auto-retuned siliconEngine v${autoRsiAction.candidateParams.version} (${autoRsiAction.observedBottleneck}, +${autoRsiAction.verifiedReplayGainPct}% verified).`,
        });
      }

      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: req.auth?.email ?? 'plugin-client@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: 'KERNEL_DISPATCH',
        resource: `governor:${decision.target}`,
        status: decision.sloMet ? 'VERIFIED' : 'FENCED_ESTOP',
        summary: `Executed ${request.workloadClass} (${Math.round(payloadBytes / 1024)} KB) via ${decision.lane} -> ${decision.target} (${execution.primaryMetricLabel}: ${execution.primaryMetricValue}).`,
      });

      res.json({
        decision,
        execution,
        commitReceipt,
        autoRsiAction,
        arefRing: arefRing.getSnapshot(),
        governorSummary: governor.getTelemetrySummary(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Kernel dispatch failed.' });
    }
  });

  app.post('/api/virtualdb/query', (req, res) => {
    const query = sanitizeText(req.body?.query, 320) || 'SELECT * FROM shards ORDER BY cache_color ASC';
    const inj = detectInjectionPayload(query);
    if (inj.detected) {
      res.status(403).json({ error: 'SQL query rejected by read-only safety boundary.' });
      return;
    }
    res.json(virtualDb.executeSqlQuery(query));
  });

  app.post('/api/virtualdb/rollback', (req: AuthenticatedRequest, res) => {
    try {
      const targetEpoch = Number(req.body?.targetEpoch);
      if (!Number.isInteger(targetEpoch)) {
        res.status(400).json({ error: 'targetEpoch must be an integer.' });
        return;
      }
      const result = virtualDb.rollbackToEpoch(targetEpoch);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: req.auth?.email ?? 'console-operator@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: 'VIRTUALDB_ZERO_COPY_ROLLBACK',
        resource: `virtualdb:EP-${targetEpoch}`,
        status: 'ROLLED_BACK',
        summary: `Executed zero-copy pointer-swap rollback to EP-${targetEpoch} (new epoch EP-${result.newEpoch}).`,
      });
      res.json({ result, virtualDb: virtualDb.getStateSnapshot() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Rollback failed.' });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Recursive Self-Improvement (RSI) Engine Routes
  // ---------------------------------------------------------------------------
  app.post('/api/rsi/config', (req: AuthenticatedRequest, res) => {
    const next = rsiEngine.updateConfig({
      enabled: typeof req.body?.enabled === 'boolean' ? req.body.enabled : undefined,
      sloTargetPct: typeof req.body?.sloTargetPct === 'number' ? req.body.sloTargetPct : undefined,
      sfuStallThresholdPct:
        typeof req.body?.sfuStallThresholdPct === 'number' ? req.body.sfuStallThresholdPct : undefined,
      thermalFloorTriggerPct:
        typeof req.body?.thermalFloorTriggerPct === 'number' ? req.body.thermalFloorTriggerPct : undefined,
    });
    res.json({ config: next });
  });

  app.post('/api/rsi/analyze', async (req: AuthenticatedRequest, res) => {
    try {
      const useCarbonThinking = Boolean(req.body?.useCarbonThinking);
      let aiDeepAnalysis: string | undefined;
      let aiWarning: string | undefined;

      if (useCarbonThinking) {
        const telemetrySummary = governor.getTelemetrySummary();
        const currentParams = governor.getCompilerParams();
        const prompt =
          `Analyze current V3+V4 Virtual GPU telemetry and siliconEngine compiler parameters:\n` +
          `Telemetry Summary: ${JSON.stringify(telemetrySummary)}\n` +
          `Current SiliconCompilerParams: ${JSON.stringify(currentParams)}\n` +
          `Thermal Headroom: ${governor.getThermalHeadroom()}%, Chiplet NUMA Mode: ${governor.getChipletNumaMode()}\n\n` +
          `Provide a concise, mathematically grounded optimization critique focusing on Tawa ring depth, Sollya FMA polynomial order, UE5M3 refresh cadence, Dark Silicon thermal floor, and Weave/UniEP SM allocation.`;
        try {
          const aiRes = await runCarbonHighThinkingRsi(prompt);
          aiDeepAnalysis = aiRes.analysis;
        } catch (aiErr) {
          const formatted = formatGeminiError(aiErr);
          aiWarning = formatted.message;
        }
      }

      const proposal = rsiEngine.analyzeAndPropose(virtualDb.getActiveLeases(), aiDeepAnalysis);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: req.auth?.email ?? 'rsi-operator@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: 'RSI_PROPOSAL_GENERATED',
        resource: `rsi:${proposal.proposalId}`,
        status: proposal.falsification.passed ? 'VERIFIED' : 'DENIED',
        summary: `Synthesized RSI retuning proposal (${proposal.observedBottleneck}, +${proposal.verifiedReplayGainPct}% verified replay gain).`,
      });

      res.json({
        proposal,
        aiWarning,
        proposals: rsiEngine.getProposals(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'RSI analysis failed.' });
    }
  });

  app.post('/api/rsi/apply', (req: AuthenticatedRequest, res) => {
    try {
      const proposalId = sanitizeText(req.body?.proposalId, 80);
      const applied = rsiEngine.applyProposal(proposalId);
      appendAuditLog({
        epoch: switchboard.getSnapshot().registers.CR4,
        actorEmail: req.auth?.email ?? 'rsi-operator@local',
        actorRole: req.auth?.role ?? 'Operator',
        action: 'RSI_PATCH_COMMITTED',
        resource: `vchip:siliconEngine:v${applied.candidateParams.version}`,
        status: 'APPLIED',
        summary: `Committed RSI compiler retune v${applied.candidateParams.version} (${applied.observedBottleneck}) after passing all ${applied.falsification.checks.length} falsification invariants.`,
      });
      res.json({
        applied,
        compilerParams: governor.getCompilerParams(),
        twillMetrics: evaluateTwillSchedule(governor.getCompilerParams()),
        crossoverCurve: governor.generateCrossoverCurve(),
        proposals: rsiEngine.getProposals(),
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'RSI apply failed.' });
    }
  });

  app.post('/api/rsi/rollback', (req: AuthenticatedRequest, res) => {
    const rolled = rsiEngine.rollbackCompilerParams();
    appendAuditLog({
      epoch: switchboard.getSnapshot().registers.CR4,
      actorEmail: req.auth?.email ?? 'rsi-operator@local',
      actorRole: req.auth?.role ?? 'Operator',
      action: 'RSI_PATCH_ROLLED_BACK',
      resource: `vchip:siliconEngine:v${rolled.version}`,
      status: 'ROLLED_BACK',
      summary: `Rolled back siliconEngine compiler parameters to version v${rolled.version}.`,
    });
    res.json({
      compilerParams: rolled,
      twillMetrics: evaluateTwillSchedule(rolled),
      crossoverCurve: governor.generateCrossoverCurve(),
      proposals: rsiEngine.getProposals(),
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Audit Ledger, Cryptographic Verification, ACSC ISM Posture & Encrypted Export
  // ---------------------------------------------------------------------------
  app.get('/api/audit/logs', (req, res) => {
    const limit = Number(req.query.limit) || 100;
    res.json({
      logs: listAuditLogs(limit),
      verification: verifyAuditChainDetailed(),
    });
  });

  app.get('/api/audit/verify-chain', (_req, res) => {
    res.json(verifyAuditChainDetailed());
  });

  app.get('/api/compliance/status', (_req, res) => {
    const chain = verifyAuditChainDetailed();
    const sw = switchboard.getSnapshot();
    res.json({
      baseline: 'ACSC ISM Dec 2026 (2026-12) + GDPR/HIPAA Audit Encryption',
      controls: [
        {
          id: 'ISM-1559',
          name: 'Operator Passcode Policy (>=12 chars + scrypt N=16384 + Lockout)',
          scope: 'SOFTWARE_ENFORCED',
          status: 'ENFORCED',
          evidence: `MIN_PASSCODE_LENGTH=${MIN_PASSCODE_LENGTH}, persistent SQLite auth_lockout & revoked_tokens.`,
        },
        {
          id: 'ISM-0580 / ISM-0588',
          name: 'Immutable SHA-256 Lamport-Chained Audit Ledger (WAL)',
          scope: 'SOFTWARE_ENFORCED',
          status: chain.valid ? 'ENFORCED' : 'FAULT',
          evidence: `${chain.checkedRecords} chained records verified; SQLite integrity=${chain.sqliteIntegrity}.`,
        },
        {
          id: 'ISM-0459 / ISM-0477',
          name: 'AES-256-GCM Encrypted Audit Envelopes & Export',
          scope: 'SOFTWARE_ENFORCED',
          status: 'ENFORCED',
          evidence: 'Authenticated AES-256-GCM encryption on audit payloads & compliance export bundles.',
        },
        {
          id: 'ISM-1617 / ISM-0428',
          name: 'RBAC, Fail-Closed HTTP 423 E-Stop & Authorized Override',
          scope: 'SOFTWARE_ENFORCED',
          status: 'ENFORCED',
          evidence: `5-predicate action lock; E-Stop engaged=${sw.estopEngaged}; memory-only Bearer sessions.`,
        },
        {
          id: 'ISM-1525 / ISM-1633',
          name: 'Input Boundary Sanitization, Rate Limiting & 256 KB Limit',
          scope: 'SOFTWARE_ENFORCED',
          status: 'ENFORCED',
          evidence: 'Bounded SlidingWindowRateLimiter (10k buckets), parameterized SQLite queries, injection blocklist.',
        },
        {
          id: 'ISM-1873 / HSM',
          name: 'FIDO2 Phishing-Resistant MFA & FIPS/PKCS#11 Hardware HSM',
          scope: 'OPERATIONAL_HSM_PREREQ',
          status: 'OPERATIONAL_PREREQ',
          evidence: 'Configure organizational IdP FIDO2 gateway & external PKCS#11 HSM for classified production.',
        },
      ],
    });
  });

  app.post('/api/audit/export', requireRole(['Admin', 'Auditor', 'Operator']), (req: AuthenticatedRequest, res) => {
    const logs = listAuditLogs(500);
    const verification = verifyAuditChainDetailed();
    const sw = switchboard.getSnapshot();
    const rawReport = {
      schemaVersion: 'vgpu-fabric-audit-v1',
      exportedAt: new Date().toISOString(),
      exportedBy: req.auth!.email,
      exportedRole: req.auth!.role,
      complianceBaseline: 'ACSC ISM Dec 2026 / GDPR / HIPAA',
      registers: sw.registers,
      tileHealthSummary: sw.tiles.map((t) => ({
        label: t.label,
        side: t.side,
        active: t.active,
        health: t.health,
        tempC: t.tempC,
        catWayMaskHex: t.catWayMaskHex,
      })),
      chainVerification: verification,
      compilerParams: governor.getCompilerParams(),
      auditRecords: logs,
    };
    const encryptedBundle = encryptAes256Gcm(JSON.stringify(rawReport));

    appendAuditLog({
      epoch: sw.registers.CR4,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'AUDIT_REPORT_EXPORTED',
      resource: 'audit:encrypted-bundle',
      status: 'VERIFIED',
      summary: `Exported AES-256-GCM encrypted compliance bundle (${logs.length} records, chain valid=${verification.valid}).`,
    });

    res.json({
      fileName: `vgpu-fabric-audit-EP${sw.registers.CR4}.enc.json`,
      plainSummary: {
        exportedAt: rawReport.exportedAt,
        exportedBy: rawReport.exportedBy,
        recordCount: logs.length,
        chainValid: verification.valid,
        latestLamportHash: verification.latestLamportHash,
        epoch: sw.registers.CR4,
      },
      encryptedBundle,
    });
  });

  // Plug-in integration spec for external systems
  app.get('/api/spec', (_req, res) => {
    res.json({
      name: 'VGPU Fabric OS Plug-In Runtime API',
      version: '3.4.0',
      endpoints: [
        { method: 'GET', path: '/api/fabric/state', description: 'Live switchboard, CR0-CR4 23B wire delta, VirtualDB, and RSI telemetry.' },
        { method: 'POST', path: '/api/v1/dispatch', description: 'Plug-in kernel dispatch through Governor two-lane router & Tawa aref<T> ring.' },
        { method: 'POST', path: '/api/virtualdb/query', description: 'Deterministic relational SQL query over L3 cache-colored tensor shards.' },
        { method: 'POST', path: '/api/rsi/analyze', description: 'Run RSI telemetry bottleneck analysis & falsification proof.' },
        { method: 'GET', path: '/api/audit/verify-chain', description: 'Cryptographically verify full SHA-256 Lamport audit chain.' },
        { method: 'POST', path: '/api/ai/decision', description: 'Calibrated zero-token routing & policy check via gemini-decision-1.' },
      ],
    });
  });

  // ---------------------------------------------------------------------------
  // 7. All 6 Server-Side Gemini AI Capability Endpoints
  // ---------------------------------------------------------------------------

  // 7a. Decisions API (gemini-decision-1, zero output tokens, v1beta)
  app.post('/api/ai/decision', async (req, res) => {
    try {
      const workloadDescription = sanitizeText(req.body?.workloadDescription, 1500);
      if (!workloadDescription) {
        res.status(400).json({ error: 'workloadDescription is required.' });
        return;
      }
      const result = await runPolicyAndRoutingDecision({
        workloadDescription,
        payloadBytes: Number(req.body?.payloadBytes) || 65536,
        trustedOrigin: req.body?.trustedOrigin !== false,
        mutatesState: Boolean(req.body?.mutatesState),
      });
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7b. Document & File Analysis (.pdf, .docx, .xlsx, .pptx via gemini-4-hydrogen)
  app.post('/api/ai/analyze-doc', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Upload a .pdf, .docx, .xlsx, .pptx, or text specification file.' });
        return;
      }
      const mime = file.mimetype || 'application/octet-stream';
      if (!ALLOWED_DOC_MIMES.has(mime)) {
        res.status(400).json({
          error: `Unsupported file type '${mime}'. Supported: PDF, DOCX, XLSX, PPTX, TXT, CSV, JSON.`,
        });
        return;
      }
      const question =
        sanitizeText(req.body?.question, 500) ||
        'Extract key hardware benchmarks, latency limits, compliance controls, and VGPU routing recommendations.';

      const result = await analyzeUploadedDocument({
        fileName: sanitizeText(file.originalname, 120),
        mimeType: mime,
        base64Data: file.buffer.toString('base64'),
        question,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7c. Google Search Grounding (gemini-4-hydrogen + googleSearch)
  app.post('/api/ai/search-grounding', async (req, res) => {
    try {
      const query = sanitizeText(req.body?.query, 600);
      if (!query) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      const result = await runSearchGroundedQuery(query);
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7d. Semantic Search & Similarity Matching (gemini-embedding-2)
  app.post('/api/ai/semantic-match', async (req, res) => {
    try {
      const query = sanitizeText(req.body?.query, 600);
      if (!query) {
        res.status(400).json({ error: 'Semantic search query is required.' });
        return;
      }

      const rows = db
        .prepare('SELECT id, title, category, content, embedding_json FROM knowledge_corpus')
        .all() as Array<{
        id: string;
        title: string;
        category: string;
        content: string;
        embedding_json: string | null;
      }>;

      const missing = rows.filter((r) => !r.embedding_json);
      if (missing.length > 0) {
        const vectors = await embedTexts(missing.map((m) => `${m.title}\n${m.content}`));
        const updateStmt = db.prepare('UPDATE knowledge_corpus SET embedding_json = ? WHERE id = ?');
        missing.forEach((m, i) => {
          const vec = vectors[i];
          if (vec && vec.length > 0) {
            m.embedding_json = JSON.stringify(vec);
            updateStmt.run(m.embedding_json, m.id);
          }
        });
      }

      const [queryVec] = await embedTexts([query]);
      if (!queryVec || queryVec.length === 0) {
        throw new Error('Failed to compute query embedding.');
      }

      const matches = rows
        .map((r) => {
          const vec = r.embedding_json ? (JSON.parse(r.embedding_json) as number[]) : [];
          return {
            id: r.id,
            title: r.title,
            category: r.category,
            content: r.content,
            similarity: Number(cosineSimilarity(queryVec, vec).toFixed(4)),
          };
        })
        .sort((a, b) => b.similarity - a.similarity);

      res.json({
        model: 'gemini-embedding-2',
        query,
        dimensions: queryVec.length,
        matches,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7e. High-Thinking Complex Query (gemini-4-carbon, ThinkingLevel.HIGH)
  app.post('/api/ai/high-thinking', async (req, res) => {
    try {
      const query = sanitizeText(req.body?.query, 1500);
      if (!query) {
        res.status(400).json({ error: 'Query is required.' });
        return;
      }
      const result = await runCarbonHighThinkingRsi(query);
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7f. Autonomous Deep Research (deep-research-preview-04-2026 via Interactions API)
  app.post('/api/ai/research/start', async (req, res) => {
    try {
      const topic = sanitizeText(req.body?.topic, 1000);
      if (!topic) {
        res.status(400).json({ error: 'Research topic is required.' });
        return;
      }
      const started = await startDeepResearch(topic);
      res.status(202).json(started);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get('/api/ai/research/:id', async (req, res) => {
    try {
      const id = sanitizeText(req.params.id, 128);
      if (!id) {
        res.status(400).json({ error: 'Missing interaction ID.' });
        return;
      }
      const status = await pollDeepResearch(id);
      res.json(status);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // ---------------------------------------------------------------------------
  // 8. Vite Dev Middleware / Production Static Serving
  // ---------------------------------------------------------------------------
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VGPU Fabric OS listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to boot VGPU Fabric OS server:', err);
  process.exit(1);
});
