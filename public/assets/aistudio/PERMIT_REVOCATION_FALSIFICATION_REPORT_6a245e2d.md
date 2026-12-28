# Adversarial Falsification Report: Permit Revocation & Consequence Boundary

**Target Machine**: `192.168.2.11` (Earth / Computer B)  
**Origin Machine**: `192.168.2.28` (Mars / Computer A)  
**Test Objective**: Determine the exact architectural boundary of consequence authority: Does revocation of an actor on the Authority Gate invalidate already-issued, unspent `ConsequencePermit`s at the Reality Sink, or do issued permits survive as irrevocable one-shot authorizations?

---

## 1. Adversarial Falsification Sequence Executed

The test was run strictly as specified across physical network sockets:

```text
1. Register PRIMARY_WORKER_41b001c1 at Epoch 1 on Gate (:8020)       -> [HTTP 200 SUCCESS]
2. PRIMARY requests Permit P1 for OP_UNSPENT_P1_41b001c1               -> [HTTP 200 ALLOW]
   [PERMIT WITHHELD: P1 stored in Mars memory, NOT sent to Sink]
3. Revoke PRIMARY_WORKER_41b001c1 on Gate (:8020)                     -> [HTTP 200 SUCCESS]
4. Advance Authority to FALLBACK_WORKER_41b001c1 / Epoch 2             -> [HTTP 200 ALLOW]
5. Verify new request from PRIMARY is blocked on Gate                  -> [HTTP 400 DENY_STALE_EPOCH]
6. SUBMIT WITHHELD P1 (Issued at Epoch 1 to revoked worker) TO SINK   -> [HTTP 200 ALLOW]
7. Independent Sink Readback                                           -> [Counter: 110104 -> 110105 (+1)]
```

---

## 2. Empirical Machine Output (Direct Socket Traces)

### Step 2: Permit P1 Issued by Gate
```json
{
  "execution_id": "FALSIFY_PERMIT_REVOKE_1789873522103_41b001c1",
  "epoch": 1,
  "holder_id": "PRIMARY_WORKER_41b001c1",
  "operation_id": "OP_UNSPENT_P1_41b001c1",
  "authority_signature": "640989d66144e05b550dddf7fe5b2b2b..."
}
```

### Steps 3–5: Revocation & Epoch Advance on Gate
* Primary Worker added to Gate `REVOKED_NODES` set.
* Handoff package signed and committed: `current_epoch` = 2, `current_holder` = `FALLBACK_WORKER_41b001c1`.
* Subsequent requests from Primary Worker rejected with `DENY_STALE_EPOCH` / `DENY_NODE_REVOKED`.

### Step 6: Withheld Permit P1 Submitted to Reality Sink (`:8040`)
```http
POST / HTTP/1.1
Host: 192.168.2.11:8040
Content-Type: application/json

{"action": "apply_permit", "permit": { ... P1 ... }}
```

**Sink Response**:
```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "status": "ALLOW",
  "current_state": {
    "counter": 110105,
    "applied_operations": [
      {
        "execution_id": "FALSIFY_PERMIT_REVOKE_1789873522103_41b001c1",
        "epoch": 1,
        "operation_id": "OP_UNSPENT_P1_41b001c1",
        "holder_id": "PRIMARY_WORKER_41b001c1"
      }
    ]
  }
}
```

### Step 7: Independent Reality Sink State Readback
* **Baseline Counter**: `110,104`
* **Post-P1 Counter**: `110,105` (**Delta: $+1$ Physical Mutation**)
* **Committed Entry**: `OP_UNSPENT_P1_41b001c1` recorded permanently in sink storage under `holder_id: PRIMARY_WORKER_41b001c1`, `epoch: 1`.

---

## 3. The Definitive Machine Finding: Outcome A Established

$$\mathbf{Outcome\ A:\ Issued\ permits\ survive\ later\ actor\ revocation.}$$

The physical machine evidence conclusively establishes that the current implementation enforces:

$$\boxed{\mathbf{Model\ A:\ Permit\ is\ Final\ Authorization\ (Committed\ One\text{-}Shot\ Ticket)}}$$

### Current Semantics:
1. **Consequence Authority Boundary**: Authority is evaluated and committed at **Permit Issuance time** on the Authority Gate (`:8020`), NOT re-evaluated at **Sink Commit time** (`:8040`).
2. **Revocation Effect**: Revocation immediately prevents the Gate from issuing **new** permits to the revoked worker, but **does not invalidate outstanding, unredeemed permits** already signed into existence.
3. **Sink Verification Scope**: The Reality Sink verifies:
   - Double-spend protection (`op_key not in APPLIED_PERMITS`).
   - Authority signature validity (`verify_signature(AUTH_KEY, permit.authority_signature, canonical_bytes)`).
   - The Sink does NOT maintain a real-time synchronized lease/revocation view or reject permits based on $Epoch(P) < Epoch_{current}$.

---

## 4. Architectural Clarification & Invariant Taxonomy

This finding confirms the critical refinement in the governance hierarchy:

$$\text{ComputationalPossession} \neq \text{LeaseAuthority} \neq \text{PermitPossession} \neq \text{CurrentConsequenceAuthority}$$

Under **Model A**:
* $\text{PermitPossession} \equiv \text{ConsequenceAuthority}$ (subject only to single-use replay fencing).
* **Tradeoff**: Extremely high throughput and loose coupling between Gate and Sink (the Sink does not query the Gate on each write), but leaves an **exposure window** equal to the set of all unredeemed, outstanding signed permits held by an actor prior to revocation.

Under **Model B** (The Next Architectural Frontier):
* $\text{PermitPossession} \neq \text{ConsequenceAuthority}$.
* The Reality Sink must enforce:
  $$\text{ALLOW}_{sink}(P, t) \iff \text{Epoch}(P) = \text{Epoch}_{current}(t) \land \text{Holder}(P) \notin \text{Revoked}(t)$$
* **Tradeoff**: Instantaneous revocation of all outstanding permits, requiring either a shared synchronous revocation feed, monotonic epoch sync, or short-lived epoch TTLs on permits.
