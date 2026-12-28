/**
 * Persistent SQLite WAL Database (server/db.ts)
 * Tables:
 * - users (RBAC: Admin | Operator | Auditor, salted scrypt hash)
 * - auth_lockout (brute-force protection)
 * - revoked_tokens (immediate jti session revocation)
 * - audit_ledger (immutable SHA-256 Lamport-chained + AES-256-GCM encrypted audit log)
 * - knowledge_corpus (indexed architectural / incident docs for Gemini Embedding 2 semantic matching)
 */

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { AuditLogRecord } from '../src/engine/contracts';
import { computeLamportSha256, encryptAes256Gcm } from './security';

const DATA_DIR = path.resolve(process.cwd(), '.vgpu-data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'vgpu-fabric.sqlite');
export const db = new Database(DB_PATH);

// ACSC ISM durability & integrity pragmas
db.pragma('journal_mode = WAL');
db.pragma('synchronous = FULL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('Admin', 'Operator', 'Auditor')),
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS auth_lockout (
    email TEXT PRIMARY KEY,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS revoked_tokens (
    jti TEXT PRIMARY KEY,
    revoked_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    epoch INTEGER NOT NULL,
    timestamp TEXT NOT NULL,
    actor_email TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    resource TEXT NOT NULL,
    status TEXT NOT NULL,
    summary TEXT NOT NULL,
    prev_lamport_hash TEXT UNIQUE NOT NULL,
    lamport_hash TEXT UNIQUE NOT NULL,
    encrypted_iv TEXT NOT NULL,
    encrypted_tag TEXT NOT NULL,
    encrypted_ciphertext TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS knowledge_corpus (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    content TEXT NOT NULL,
    embedding_json TEXT,
    updated_at TEXT NOT NULL
  );
`);

export interface UserRow {
  id: number;
  email: string;
  display_name: string;
  role: 'Admin' | 'Operator' | 'Auditor';
  password_hash: string;
  created_at: string;
}

const GENESIS_PREV_HASH = '0'.repeat(64);

const insertAuditTxn = db.transaction(
  (entry: {
    epoch: number;
    actorEmail: string;
    actorRole: 'Admin' | 'Operator' | 'Auditor' | 'System';
    action: string;
    resource: string;
    status: AuditLogRecord['status'];
    summary: string;
    sensitiveDetail: Record<string, unknown>;
  }): AuditLogRecord => {
    const last = db
      .prepare('SELECT lamport_hash FROM audit_ledger ORDER BY id DESC LIMIT 1')
      .get() as { lamport_hash: string } | undefined;

    const prevHash = last?.lamport_hash ?? GENESIS_PREV_HASH;
    const timestamp = new Date().toISOString();
    const receiptPayload = JSON.stringify({
      epoch: entry.epoch,
      timestamp,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      action: entry.action,
      resource: entry.resource,
      status: entry.status,
      summary: entry.summary,
    });
    const lamportHash = computeLamportSha256(prevHash, receiptPayload);
    const encrypted = encryptAes256Gcm(
      JSON.stringify({ ...entry.sensitiveDetail, receiptPayload })
    );

    const info = db
      .prepare(
        `INSERT INTO audit_ledger (
          epoch, timestamp, actor_email, actor_role, action, resource, status, summary,
          prev_lamport_hash, lamport_hash, encrypted_iv, encrypted_tag, encrypted_ciphertext
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.epoch,
        timestamp,
        entry.actorEmail,
        entry.actorRole,
        entry.action,
        entry.resource,
        entry.status,
        entry.summary,
        prevHash,
        lamportHash,
        encrypted.ivHex,
        encrypted.authTagHex,
        encrypted.ciphertextB64
      );

    return {
      id: Number(info.lastInsertRowid),
      epoch: entry.epoch,
      timestamp,
      actorEmail: entry.actorEmail,
      actorRole: entry.actorRole,
      action: entry.action,
      resource: entry.resource,
      status: entry.status,
      summary: entry.summary,
      prevLamportHash: prevHash,
      lamportHash,
      encryptedPayloadIv: encrypted.ivHex,
      encryptedPayloadTag: encrypted.authTagHex,
    };
  }
);

export function appendAuditLog(entry: {
  epoch: number;
  actorEmail: string;
  actorRole: 'Admin' | 'Operator' | 'Auditor' | 'System';
  action: string;
  resource: string;
  status: AuditLogRecord['status'];
  summary: string;
  sensitiveDetail?: Record<string, unknown>;
}): AuditLogRecord {
  return insertAuditTxn({
    ...entry,
    sensitiveDetail: entry.sensitiveDetail ?? {},
  });
}

export function listAuditLogs(limit = 100): AuditLogRecord[] {
  const rows = db
    .prepare(
      `SELECT id, epoch, timestamp, actor_email, actor_role, action, resource, status, summary,
              prev_lamport_hash, lamport_hash, encrypted_iv, encrypted_tag
       FROM audit_ledger ORDER BY id DESC LIMIT ?`
    )
    .all(Math.min(500, Math.max(1, limit))) as Array<{
    id: number;
    epoch: number;
    timestamp: string;
    actor_email: string;
    actor_role: 'Admin' | 'Operator' | 'Auditor' | 'System';
    action: string;
    resource: string;
    status: AuditLogRecord['status'];
    summary: string;
    prev_lamport_hash: string;
    lamport_hash: string;
    encrypted_iv: string;
    encrypted_tag: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    epoch: r.epoch,
    timestamp: r.timestamp,
    actorEmail: r.actor_email,
    actorRole: r.actor_role,
    action: r.action,
    resource: r.resource,
    status: r.status,
    summary: r.summary,
    prevLamportHash: r.prev_lamport_hash,
    lamportHash: r.lamport_hash,
    encryptedPayloadIv: r.encrypted_iv,
    encryptedPayloadTag: r.encrypted_tag,
  }));
}

/**
 * Full-history cryptographic verification of the entire SHA-256 Lamport audit chain.
 */
export function verifyAuditChainDetailed(): {
  valid: boolean;
  checkedRecords: number;
  latestLamportHash: string;
  brokenAtId: number | null;
  sqliteIntegrity: string;
} {
  const rows = db
    .prepare(
      `SELECT id, epoch, timestamp, actor_email, actor_role, action, resource, status, summary,
              prev_lamport_hash, lamport_hash
       FROM audit_ledger ORDER BY id ASC`
    )
    .all() as Array<{
    id: number;
    epoch: number;
    timestamp: string;
    actor_email: string;
    actor_role: string;
    action: string;
    resource: string;
    status: string;
    summary: string;
    prev_lamport_hash: string;
    lamport_hash: string;
  }>;

  let expectedPrev = GENESIS_PREV_HASH;
  let brokenAtId: number | null = null;
  let latestHash = GENESIS_PREV_HASH;

  for (const r of rows) {
    if (r.prev_lamport_hash !== expectedPrev) {
      brokenAtId = r.id;
      break;
    }
    const receiptPayload = JSON.stringify({
      epoch: r.epoch,
      timestamp: r.timestamp,
      actorEmail: r.actor_email,
      actorRole: r.actor_role,
      action: r.action,
      resource: r.resource,
      status: r.status,
      summary: r.summary,
    });
    const recomputed = computeLamportSha256(r.prev_lamport_hash, receiptPayload);
    if (recomputed !== r.lamport_hash) {
      brokenAtId = r.id;
      break;
    }
    expectedPrev = r.lamport_hash;
    latestHash = r.lamport_hash;
  }

  const integrityRow = db.pragma('integrity_check') as Array<{ integrity_check: string }>;
  const sqliteIntegrity = integrityRow[0]?.integrity_check ?? 'ok';

  return {
    valid: brokenAtId === null && sqliteIntegrity === 'ok',
    checkedRecords: rows.length,
    latestLamportHash: latestHash,
    brokenAtId,
    sqliteIntegrity,
  };
}

/** Seed deterministic architectural & incident corpus for Gemini Embedding 2 semantic matching */
function seedBaselineRecords(): void {
  const auditCount = (db.prepare('SELECT COUNT(*) as c FROM audit_ledger').get() as { c: number }).c;
  if (auditCount === 0) {
    appendAuditLog({
      epoch: 1040,
      actorEmail: 'system@vgpu-fabric.local',
      actorRole: 'System',
      action: 'GENESIS_BOOT',
      resource: 'raftslab:switchboard',
      status: 'VERIFIED',
      summary: 'Initialized V3+V4 Unified Control Plane with pinned L3 CAT arenas, 23B CR0-CR4 bus, and WAL durability.',
      sensitiveDetail: { catWays: 8, wireDeltaBytes: 23, journalMode: 'WAL' },
    });
  }

  const corpusCount = (db.prepare('SELECT COUNT(*) as c FROM knowledge_corpus').get() as { c: number }).c;
  if (corpusCount === 0) {
    const items = [
      {
        id: 'kb-sdr-otfs',
        title: '6G OTFS-NCC Real-Time DSP Latency Compression (RTF 0.89)',
        category: 'DSP / SDR',
        content:
          '1D linearized lookup tables (3.85x speedup) and single-cycle fmaxf/fminf saturation clipping keep 64 KB SDR signal processing on host CPU SIMD at 12.5 us, avoiding 1,200 us PCIe transfer stalls and holding RTF at 0.89 below the 1.0 real-time deadline.',
      },
      {
        id: 'kb-chiplet-numa',
        title: 'Micro-GPU Chiplet NUMA Cache-Capacity Penalty Absorption',
        category: 'Hardware Routing',
        content:
          'Disaggregated uGPU chiplets incur +180 us cross-die NUMA sync and 20% bandwidth/ALU degradation due to L2 replication (-20.7% ResNet-50, -24.0% MST graph analytics). Governor automatically routes 16 MB graphics back to cache-colored CPU virtualdb when offload exceeds 1,328 us.',
      },
      {
        id: 'kb-sollya-sfu',
        title: 'Sollya Order-3 FMA Polynomial Bypass for Blackwell MUFU.EX2 Wall',
        category: 'Compiler / Precision',
        content:
          'Blackwell B200 doubles BF16 Tensor Cores to 8192 ops/cycle/SM while MUFU.EX2 stays flat at 16 ops/cycle/SM. Cody-Waite range reduction plus 3rd-degree minimax polynomial offloads 2^x softmax onto FMA units with conditional rescaling removing 90% of redundant vector scaling.',
      },
      {
        id: 'kb-ue5m3-fp4',
        title: 'UE5M3 Unsigned Microscaling for Stable FP4 Training',
        category: 'Compiler / Precision',
        content:
          'Replacing signed E4M3 block scales (448.0 cap) with unsigned UE5M3 ([0,5,3]) expands maximum scale to 61,440 (137x headroom), eliminating Randomized Hadamard Transforms and boosting model-body throughput by 21.2% with D=50 sample-and-hold scaling.',
      },
      {
        id: 'kb-sriov-security',
        title: 'Intel Xe Gen12+ Hardware SR-IOV vs Legacy GVT-g & AMD Reset Bug',
        category: 'Virtualization',
        content:
          'Hardware SR-IOV delivers ~97% native performance with live migration and isolated PCI Virtual Functions, avoiding VMware vSGA shader compiler exposure. Consumer AMD Vega/Navi cards suffer PCI bus reset bugs unsuitable for unattended multi-tenant isolation.',
      },
      {
        id: 'kb-weave-megaflux',
        title: 'Weave / UniEP Dynamic SM Role-Switching & MegaFlux Skew Resilience',
        category: 'Multi-GPU MoE',
        content:
          'Dynamic prologue solver c* = argmin max(t_comm, t_comp) plus temporal bubble-stealing lifts active SM utilization from 25.3% to 91.3% (2.89x MoE speedup). MegaFlux pipelines on-device expert replication hiding 91-100% of backward reduction costs.',
      },
      {
        id: 'kb-prima-halda',
        title: 'Prima.cpp Pipelined-Ring Parallelism & Halda Consumer Cluster Scheduler',
        category: 'Distributed Cluster',
        content:
          'Overlaps mmap disk prefetching with ring transfers across Wi-Fi consumer nodes, dropping 0-1 layer bottleneck devices to run 70B models at 674 ms/token (15.01x faster than llama.cpp) while holding host RAM pressure below 6% and cutting energy 81%.',
      },
      {
        id: 'kb-cat-hugepages',
        title: 'Day-1 Gravity Seal: Pinned 2MB HugePages + Intel CAT L3 Cache Coloring',
        category: 'Memory Spine',
        content:
          'Standard 4 KB OS MMU paging scatters virtual offsets across random physical frames. Pinning virtualdb sourceStore arenas in 2 MB/1 GB HugePages with disjoint Intel CAT L3 way bitmasks guarantees 46.8 GB/s DDR4-3200 saturation and 99.2% multi-tenant SLO.',
      },
    ];
    const stmt = db.prepare(
      'INSERT OR IGNORE INTO knowledge_corpus (id, title, category, content, updated_at) VALUES (?, ?, ?, ?, ?)'
    );
    const now = new Date().toISOString();
    for (const item of items) {
      stmt.run(item.id, item.title, item.category, item.content, now);
    }
  }
}

seedBaselineRecords();
