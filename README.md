<div align="center">
  <img src="./public/vswitch-logo.webp" alt="VEKLOM VSwitch — The Sovereign Agent Switchboard" width="460" />
</div>

# VEKLOM VSwitch

**The Sovereign Agent Switchboard · JIT-Leased, Proven & Fail-Closed**

Unified sovereign control plane and CLI interconnect (`veklom` / `skies` / `vek-asd` / `activecore`) powering the VEKLOM ecosystem (ArbiterOS, SEKED-Ridge, SAIQ, ABIDE/CAPPO, PGL, and MCP).

## Core Capabilities (Verified · 47/47 Tests Passing)

- **Hardened Loopback & MCP Perimeter** — Defaults to `127.0.0.1` binding with `/ws` origin guard, strict `additionalProperties: false` MCP schemas, and zero-mock runtime telemetry.
- **Tiered Model Router + 3-Strike Escalation** — Classifies prompts (`SIMPLE` → `REASONING`), caches via SHA-256 10-min LRU, and auto-escalates stuck loops.
- **4-Tier Governance Trust Ladder** — `DO_FREELY` → `SHOW_ME_FIRST` → `ALWAYS_ASK` → fail-closed **HTTP `423` `NEVER`**.
- **1 Sovereign Agent + 130 Hot-Swappable Mission Profiles** — Dynamically loads `.md` task profiles on speed dial (`/api/missions`, `/api/missions/dispatch`) without idle process bloat.
- **JIT Merkle-DAG Skill & Cartridge Pipeline** — Content-addresses all skills, Lab cartridges, and mission profiles into one SHA-256 Merkle-DAG (`/api/skills/dag`), mounting only the active step's skill and revoking immediately before the next step (`/api/pipeline/run`).
- **Hardened Cartridge Spine & SEKED-Ridge (`RCPT-1328` / `RCPT-1335`)** — Monotone parent→child lineage taint tracking (0% fork bypass), zero-allocation 4,096-slot TypedArray LUT cache, 2-seed zero-drift replication gate, and V-Chip/vGPU + Lock Contention allocation (`GovernorRuntime.governWithStabilityGate`).
- **Governed Compute & Tool-Level RSI** — Ephemeral single-use `0 → 1` capability permits (`/api/permits/*`), tamper-evident PGL hash chain (`/api/pgl/ledger`), compute-weighted token buckets with HTTP `429` jittered backpressure (`/api/compute/meter`), and 2-seed Tool-RSI promotion gate (`/api/rsi/promote-tool`).

## Quick Start

```bash
npm install
npm run start:local
```

Opens at `http://127.0.0.1:4400` (`npm run lint` · `npm test`).
