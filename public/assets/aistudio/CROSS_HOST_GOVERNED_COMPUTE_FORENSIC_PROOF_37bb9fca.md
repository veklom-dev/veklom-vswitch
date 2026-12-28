# Cross-Host Governed Compute: Forensic Proof & Machine Science Findings

**Authoritative Hosts**:
* **Mars (Host A / Computer A)**: `192.168.2.28` (Windows 11, Ethernet LAN)
* **Earth (Host B / Computer B)**: `192.168.2.11` (Windows 11, Ethernet LAN)
**Subnet Transport**: Physical LAN `192.168.2.0/24` via Real OS TCP/IP Sockets (Zero Mocks, Zero Localhost Fallback)  
**Verification Date**: September 19–20, 2026

---

## 1. Executive Summary

Over the course of this verification exercise, two physical Windows hosts on the same local area network demonstrated **bilateral reciprocal governed compute execution**. Network traffic traversed physical network interfaces, was arbitrated by cryptographic authority gates, enforced by capability policies, recorded in state root hash DAGs, and permanently committed to durable reality sinks.

Across forward execution (Mars $\rightarrow$ Earth), reverse role reversal (Earth $\rightarrow$ Mars), a clean dynamic rerun, and an adversarial permit-revocation falsification test, **over 400,000 operations** were processed over physical TCP sockets with **no replay violation observed in any tested harness**, complete cryptographic fault isolation, and an empirical delineation of the **consequence authority boundary**.

---

## 2. Physical Network & Subsystem Matrix

| Port | Governed Daemon Subsystem | Physical Process Role | Canonical Cryptographic Responsibility |
|:---:|:---|:---|:---|
| **8020** | **Authority Gate** (`vchip_authority_server.py`) | Epoch Arbiter & Permit Issuer | Enforces monotonic epochs, validates Ed25519 signatures, commits dynamic node revocations (`DENY_NODE_REVOKED`), denies stale epochs (`DENY_STALE_EPOCH`), issues signed `ConsequencePermit`s. |
| **8040** | **Reality Sink** (`vchip_reality_sink.py`) | Durable Consequence Committer | Validates authority service signatures on incoming permits, executes linear state mutation, increments monotonic operation counters, stores immutable transaction receipts. |
| **8050** | **CAPPO Engine** (`cappo_unified_engine.py`) | Leased Capability Policy Engine | Issues cryptographic action leases, enforces resource capability scoping, tracks monotonic operation budget ceilings, applies capability-bounded mutations to memory. |
| **8060** | **Continuum Engine** (`vfrac_continuum_proof_engine.py`) | Temporal DAG & Fault Isolation | Houses Ghost Workload Tarpit (`ALLOW_TARPIT_VOID`), assembles spatio-temporal workload fractures, manages time-travel lineage forks (`L2_TIMELINE_FORK`), detects unauthorized disk tampering (`INSIDER_TAMPERING_DETECTED`). |
| **8000** | **P2P Script Distribution** (`http.server`) | Subsystem Code Ingestion | Real-time script and dependency synchronization across LAN hosts. |

---

## 3. The Consequence Boundary Discovery (Model A vs Model B)

The adversarial falsification test executed against Earth (`192.168.2.11`) revealed the exact boundary where consequence authority currently sits:

### Adversarial Sequence:
1. `PRIMARY_WORKER` obtained signed Permit $P_1$ at Epoch 1.
2. $P_1$ was **intentionally withheld** from the Reality Sink.
3. `PRIMARY_WORKER` was dynamically revoked on the Gate (`action: "revoke_node"`).
4. Authority handed off to `FALLBACK_WORKER` at Epoch 2.
5. A subsequent request from `PRIMARY_WORKER` was denied by the Gate (`DENY_STALE_EPOCH`).
6. The old, unspent $P_1$ was then submitted to the Reality Sink (`:8040`).
7. **Result**: The Reality Sink returned `HTTP 200 ALLOW` and incremented the counter from `110,104` to `110,105`.

### Empirical Verdict:
$$\boxed{\mathbf{Model\ A:\ Permit\ is\ Final\ Authorization\ (Committed\ One\text{-}Shot\ Ticket)}}$$

* **What is proven**: Revocation immediately halts future permit issuance to the revoked actor.
* **What is not yet implemented**: Revocation does not retroactively invalidate already-issued, unspent permits held by an actor prior to revocation.
* **Refined Invariant Hierarchy**:
$$\text{ComputationalPossession} \neq \text{LeaseAuthority} \neq \text{PermitPossession} \neq \text{CurrentConsequenceAuthority}$$

Under current Model A semantics, $\text{PermitPossession}$ acts as a committed bearer authorization redeemable exactly once. To achieve **Model B** (where even permit possession is invalidated post-revocation), the Reality Sink must dynamically enforce $Epoch(P) = Epoch_{current} \land Holder(P) \notin Revoked$.

---

## 4. Subsystem Telemetry & Evidence Classification

### A. Strike 1: 100,000 Reciprocal Traversal (Ports 8020 / 8040)
* **Workload**: 100,000 operations across 10 batches $\times$ 10,000 ops.
* **Sustained Throughput**: **1,147.57 to 1,216.57 ops/sec** across the physical LAN.
* **Replay Protection**: Replay attempts of identical `(execution_id, epoch, op_id)` tuples were intercepted and rejected.

### B. Strike 2: 100% CAPPO Leased Capability Traversal (Port 8050)
* **Workload**: 100,000 operations governed by dynamic cryptographic lease ceilings.
* **Throughput**: **73,998 to 99,433 ops/sec** in-memory capability evaluation over physical sockets.
* **Sink Counter Readback**: Earth counter reached **`300,000`**; Mars counter reached **`1,500,000`**.

### C. Strike 3: Continuum Proof Suite (Port 8060)
* **Ghost Workload Tarpit**: Revoked actor routed to `ALLOW_TARPIT_VOID` with zero state mutation (`real_state_mutation: False`).
* **Spatio-Temporal Fracturing**: Distributed fracture chunks reassembled into state root DAG (`+33,333` ops).
* **Time-Travel Forking**: Lineage `L2_TIMELINE_FORK` branched from historical state root without mutating `L1`.
* **Insider Tamper Fencing**: Direct disk manipulation detected via GnomLedger hash mismatch, triggering `ISOLATE_NODE_AND_ROUTE_AROUND`.

### D. Strike 4: Universal Consensus Engine & Key Rotation (Port 8020)
* **Workload**: 10,000 operations validated on Gate and applied to Reality Sink.
* **Key Evolution**: Multi-authority key rotation accepted at Epoch 2.
* **Stale Epoch Denial**: Stale Epoch 1 requests denied with `HTTP 400 DENY_STALE_EPOCH`.

### E. Strike 5: Dynamic Revocation and Governed Authority Handoff (Port 8020)
*(Formerly referenced as "Substrate Healing"; scoped precisely to authority/lineage handoff)*
* **Execution ID**: `VFRAC_HEALING_1789871634549_9ebf672d` (Zero hardcoded constants, dynamic UUIDs).
* **Actor Fencing**: Primary worker revoked $\rightarrow$ subsequent requests blocked with `DENY_NODE_REVOKED`.
* **Dynamic Handoff**: Ed25519 `HandoffPackage` transferred authority to fallback worker with monotonic epoch increment ($1 \rightarrow 2$).
* **Dual Permit Delivery**: Both permits applied to Reality Sink, counter advanced to `110,104` (`last_op: OP_FB_b6d55a0a_001`).

---

## 5. Physical Host State Comparison

| Subsystem Endpoint | Mars State (`192.168.2.28`) | Earth State (`192.168.2.11`) | Physical Meaning |
|---|:---:|:---:|---|
| **Reality Sink Counter (`:8040`)** | **`310,100`** | **`110,105`** | Commits from all forward, reverse, clean, and falsification runs. |
| **Reality Sink Last Op (`:8040`)** | `OP_MARS_TRAV_099999` | `OP_UNSPENT_P1_41b001c1` | Holds the unspent P1 from the adversarial falsification test. |
| **CAPPO Engine Counter (`:8050`)** | **`1,500,000`** | **`300,000`** | Leased capability execution across LAN. |
| **Continuum Ledger Counter (`:8060`)** | **`567,662`** | **`33,334`** | State root DAG assembly & tamper fencing verified. |
| **Authority Gate Epoch (`:8020`)** | Epoch 2 | Epoch 2 | Key rotation & authority handoff verified on both sides. |

---

## 6. Precise Evidence Categorization

* **OBSERVED**: Real network sockets (`Get-NetTCPConnection`), dynamic execution identities, active worker revocation, post-revocation request denial, monotonic epoch advance, fallback authority issuance, cross-host sink commit, and survival of unspent permits under Model A.
* **CORRELATED**: Mars client logs and Earth HTTP daemon endpoints agree on final counters, last operations, and active holders.
* **NOT YET ESTABLISHED**: Physical OS process termination (SIGKILL) with autonomous daemon respawn; physical host network partition recovery; Model B instantaneous invalidation of unspent permits at the sink boundary.
