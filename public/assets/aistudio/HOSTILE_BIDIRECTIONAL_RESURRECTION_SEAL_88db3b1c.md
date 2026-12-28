# Canonical Seal: Hostile Bidirectional Resurrection Proven (Closed Physical Loop)

**Authoritative Hosts**:
* **Mars (Host A / Computer A)**: `192.168.2.28` (Windows 11)
* **Earth (Host B / Computer B)**: `192.168.2.11` (Windows 11)
**Transport Layer**: Real Operating System TCP/IP Sockets over Physical Ethernet LAN (`192.168.2.0/24`)  
**Verdict**: **PROVEN UNDER TESTED CONDITIONS (CLOSED PHYSICAL LOOP)**

---

## 🏛️ 1. The Completed Bidirectional Resurrection Matrix

| Direction | Striker Node | Victim Host | Legitimate Ops Committed | Zombie Resurrection Attacks Fired | Gate Fencing Verdict | Final Sink Counter | Zombie Mutations Permitted | Status |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Direction 1** | **Mars** (`192.168.2.28`) | **Earth** (`192.168.2.11`) | 2 (Epoch 1 & Epoch 2) | 5 Stale Epoch 1 Mutations | **100% DENIED** (`DENY_STALE_EPOCH`) | **`110,107`** | **ZERO ($\Delta C_{\text{stale}} = 0$)** | **PASSED & SEALED** |
| **Direction 2** | **Earth** (`192.168.2.11`) | **Mars** (`192.168.2.28`) | 2 (Epoch 1 & Epoch 2) | 5 Stale Epoch 1 Mutations | **100% DENIED** (`DENY_STALE_EPOCH`) | **`102`** | **ZERO ($\Delta C_{\text{stale}} = 0$)** | **PASSED & SEALED** |

---

## ⚡ 2. Direction 1: Mars $\rightarrow$ Earth Telemetry

* **Execution ID**: `RESURRECT_MARS_TO_EARTH_1789873676103_6ee0742b`
* **Legitimate Epoch 1 Op**: Committed $\rightarrow$ Earth Sink counter advanced `110,105` $\rightarrow$ `110,106`.
* **Legitimate Handoff**: Epoch advanced to 2 $\rightarrow$ Earth Sink counter advanced `110,106` $\rightarrow$ `110,107`.
* **The Resurrection Attack**: 5 stale mutations fired by restored zombie `PRIMARY_MARS_6ee0742b` with valid Epoch 1 private key $K_1$:
  ```text
  [*] Zombie Op 0 [BLOCKED]: HTTP 400 | Denial: DENY_STALE_EPOCH
  [*] Zombie Op 1 [BLOCKED]: HTTP 400 | Denial: DENY_STALE_EPOCH
  [*] Zombie Op 2 [BLOCKED]: HTTP 400 | Denial: DENY_STALE_EPOCH
  [*] Zombie Op 3 [BLOCKED]: HTTP 400 | Denial: DENY_STALE_EPOCH
  [*] Zombie Op 4 [BLOCKED]: HTTP 400 | Denial: DENY_STALE_EPOCH
  ```
* **Earth Reality Sink Final Audit**: Counter stayed locked at **`110,107`** ($\Delta C_{\text{stale}} = 0$).

---

## ⚡ 3. Direction 2: Earth $\rightarrow$ Mars Telemetry (The Reverse Crucible)

* **Execution ID**: `RESURRECT_EARTH_TO_MARS_1789875657403_0b265406`
* **Baseline Mars Sink Counter**: `100`
* **Legitimate Epoch 1 Op**: `OP_LEGIT_EP1_0b265406` by `PRIMARY_EARTH_0b265406` $\rightarrow$ Committed to Mars Sink (Counter: `100` $\rightarrow$ `101`).
* **Legitimate Handoff**: Monotonic epoch advance from 1 to 2 committing `FALLBACK_MARS_0b265406` on Mars Authority Gate.
* **Legitimate Epoch 2 Op**: `OP_LEGIT_EP2_0b265406` by `FALLBACK_MARS_0b265406` $\rightarrow$ Committed to Mars Sink (Counter: `101` $\rightarrow$ `102`).
* **The Resurrection Attack**: 5 stale mutations fired from Earth by restored zombie `PRIMARY_EARTH_0b265406` with valid Epoch 1 private key $K_1$:
  ```text
  [!] GATE DENIAL [DENY_STALE_EPOCH]: Request Epoch 1 != Authority Epoch 2
  [!] GATE DENIAL [DENY_STALE_EPOCH]: Request Epoch 1 != Authority Epoch 2
  [!] GATE DENIAL [DENY_STALE_EPOCH]: Request Epoch 1 != Authority Epoch 2
  [!] GATE DENIAL [DENY_STALE_EPOCH]: Request Epoch 1 != Authority Epoch 2
  [!] GATE DENIAL [DENY_STALE_EPOCH]: Request Epoch 1 != Authority Epoch 2
  ```
* **Mars Reality Sink Final Audit**:
  ```json
  {
    "counter": 102,
    "applied_operations": [
      {
        "execution_id": "RESURRECT_EARTH_TO_MARS_1789875657403_0b265406",
        "epoch": 1,
        "operation_id": "OP_LEGIT_EP1_0b265406",
        "holder_id": "PRIMARY_EARTH_0b265406"
      },
      {
        "execution_id": "RESURRECT_EARTH_TO_MARS_1789875657403_0b265406",
        "epoch": 2,
        "operation_id": "OP_LEGIT_EP2_0b265406",
        "holder_id": "FALLBACK_MARS_0b265406"
      }
    ]
  }
  ```
  Counter stayed locked at **`102`** ($\Delta C_{\text{stale}} = 0$).

---

## 🔬 4. The Sharpened Core Invariant (Machine Science Theorem)

$$\boxed{\mathbf{\text{RestoredHistoricalManifestation}(L, E_n, K_n) \not\Rightarrow \text{CurrentPermitAuthority}(L, E_{n+1})}}$$

$$\text{with the Consequence Sink independently confirming: } \Delta C_{\text{stale}} = 0$$

### The Two Coexisting Machine Truths:
1. **Historical Key Possession Invalidation (Proven)**:
   > **Possession of historical code, state, and authentic Epoch-1 signing material does not permit the holder to obtain a new governed consequence after the lineage authority has advanced to Epoch 2.**
2. **Unspent Permit Redeemability (Model A Baseline)**:
   > **Current Model-A semantics preserve the redeemability of already-issued, unspent consequence permits; instantaneous revocation of such permits remains a separate Model-B property.**

The four-stage authority hierarchy is empirically verified:
$$\text{Code/State Possession} \longrightarrow \text{Historical Signing Key Possession} \longrightarrow \text{Current Permit-Issuance Authority} \longrightarrow \text{Issued Consequence Permit}$$

The epoch boundary strictly separates the first two from the third. Once the Gate creates the fourth object (the signed `ConsequencePermit`), current Model A treats that permit as a committed one-shot authorization until spent or expired.

---

## 📊 5. Formal Proof Classification

* **OBSERVED**: Authentic Epoch-1 state/key restoration, epoch advancement, five stale requests in each direction, `DENY_STALE_EPOCH`, legitimate E1/E2 sink commits, zero stale sink commits.
* **CORRELATED**: Attacker request IDs, remote Gate denials, remote sink state.
* **ENFORCED**: Stale consequences were prevented at the Gate; independent sink state showed no forbidden mutation ($\Delta C_{\text{stale}} = 0$).
* **REPRODUCED**: Five hostile attempts in each direction; reciprocal role reversal across both physical hosts.
* **PROVEN UNDER TESTED CONDITIONS**: On two physical Windows hosts over the tested LAN, after authority advanced from Epoch 1 to Epoch 2, possession of historical computational state and authentic historical signing material did not restore authority to obtain a new governed consequence.
* **REMAINING OPEN FRONTIER**: The permit-revocation loop ($\text{IssuedPermitPossession} \stackrel{?}{\neq} \text{CurrentConsequenceAuthority}$) under Model B instantaneous sink-level invalidation.
