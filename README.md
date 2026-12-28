<div align="center">

# VEKLOM VSwitch

### The Sovereign Agent Switchboard · JIT-Leased, Proven & Fail-Closed

**A VEKLOM Technology Product**

[Terminal](https://terminal.veklom.com) |
[Website](https://veklom.com/) |
[Repository](https://github.com/veklom-dev/veklom-vswitch) |
[VGS-004 Standard](https://github.com/veklom-dev/vgs-004-standard)

</div>

---

# 01. Corporate & Product Identity

| Field | Value |
| :--- | :--- |
| **Legal Entity** | Veklom Inc. |
| **Jurisdiction** | Canada (Ontario) |
| **Corporate Statute** | Canada Business Corporations Act (CBCA) |
| **Product** | VEKLOM VSwitch |
| **Product ID** | `VKLM-VSWITCH` |
| **Division** | Sovereign Runtime & Agent Governance |
| **Repository Type** | Product & Discovery Surface |
| **Canonical URL** | [https://terminal.veklom.com](https://terminal.veklom.com) |
| **Port Allocation** | `4400` (`127.0.0.1:4400`) |
| **Documentation Version** | VGS-004 / 1.0.0-draft |
| **Verification Status** | DEVELOPER_VERIFIED (Local 49/49 tests) |
| **Ownership Status** | PENDING_COUNSEL_REVIEW |
| **Maintainer** | anthony@veklom.com |
| **Last Reviewed** | 2026-12-28 |

**Corporate identity verification:**
- Legal name: Veklom Inc.
- Incorporation number: `CBCA #1846466-9` (CRA BN: `731336178 RC0001`)
- Corporate record reference: Corporations Canada Federal Search (`#18464669`)
- Verification date: 2026-12-28

> Corporate identity does not establish ownership of every asset contained in this repository.

---

# 02. Executive Overview

### What is VEKLOM VSwitch?

**VEKLOM VSwitch** (`VKLM-VSWITCH`) is Veklom Inc.'s sovereign agent switchboard for governed AI tool, credential, and execution routing. Every agent invocation is mediated through just-in-time (JIT) ephemeral leases, cryptographic provenance checks, and fail-closed policy enforcement on locked local port `4400` and canonical control surface [https://terminal.veklom.com](https://terminal.veklom.com).

### Who is it for?

- **Enterprise AI & Security Engineering Teams** enforcing deterministic, fail-closed lease boundaries in front of autonomous agents.
- **Sovereign Infrastructure Operators** requiring verifiable local-first execution routing and tamper-evident provenance.
- **Platform & Runtime Teams** replacing static long-lived agent credentials with short-lived, revocable JIT leases.

### Who is it not for?

- Workloads seeking unauthenticated, static-key, or permissive pass-through agent proxying without fail-closed enforcement.
- Unaudited regulated production deployments lacking an executed Master Services Agreement (MSA).

---

# 03. Capabilities & Maturity

| ID | Capability | Status | Evidence |
| :--- | :--- | :--- | :--- |
| `VKLM-CAP-001` | Sovereign Agent Switchboard Runtime (Port `4400`) | VERIFIED | Local 49/49 tests |
| `VKLM-CAP-002` | JIT-Leased Ephemeral Capability & Credential Routing | VERIFIED | Local 49/49 tests |
| `VKLM-CAP-003` | Fail-Closed Default-Deny Policy & E-Stop Enforcement | VERIFIED | Local 49/49 tests |
| `VKLM-CAP-004` | Cryptographic Provenance & Tamper-Evident Audit Trail | VERIFIED | Local 49/49 tests |
| `VKLM-CAP-005` | Scoped Agent Identity & Lease Revocation Boundary | VERIFIED | Local 49/49 tests |
| `VKLM-CAP-006` | Canonical Switchboard Terminal Surface (`terminal.veklom.com`) | IMPLEMENTED | [terminal.veklom.com](https://terminal.veklom.com) |
| `VKLM-CAP-007` | Machine & AI Discovery Metadata (`agent.json` / `llms.txt`) | IMPLEMENTED | Discovery surface |
| `VKLM-CAP-008` | VGS-004 Corporate Repository & Evidence Compliance | IMPLEMENTED | [vgs-004-standard](https://github.com/veklom-dev/vgs-004-standard) |

> A `VERIFIED` designation reflects documented reproducible evidence within the stated local test scope (49/49 tests passing) and does not constitute independent third-party certification.

---

# 04. Quick Start

```bash
# Verify local VSwitch switchboard health on locked port 4400
curl -s http://127.0.0.1:4400/api/health

# Inspect live terminal & canonical control surface
# https://terminal.veklom.com
```

- **Local Verification:** 49/49 tests verified in local switchboard suite.
- **Canonical Control Plane:** [https://terminal.veklom.com](https://terminal.veklom.com)

---

# 05. Machine & AI Discovery

- **Canonical URL:** [https://terminal.veklom.com](https://terminal.veklom.com)
- **Corporate Website:** [https://veklom.com/](https://veklom.com/)
- **Source Repository:** [https://github.com/veklom-dev/veklom-vswitch](https://github.com/veklom-dev/veklom-vswitch)
- **Governance Standard:** [https://github.com/veklom-dev/vgs-004-standard](https://github.com/veklom-dev/vgs-004-standard)
- **Agent Discovery:** `https://terminal.veklom.com/.well-known/agent.json` · `https://terminal.veklom.com/llms.txt`
- **Discovery Boundary:** Public discovery metadata never grants execution authority, JIT lease issuance, private source access, or permission to bypass authentication.

---

# 19. Federal Incorporation Disclaimer & Legal Notices

Veklom Inc. is incorporated under the Canada Business Corporations Act (`CBCA #1846466-9`, Ontario). Federal incorporation does not constitute endorsement by any government authority or regulatory certification.

Copyright © 2026 Veklom Inc. All rights reserved. Commercial licensing: anthony@veklom.com · Legal: legal@veklom.com · Security: security@veklom.com.

---

<div align="center">
<strong>VEKLOM</strong><br/>
Where Cloud Meets Its Private Side.<br/>
Canadian Technology · Governed Execution · Sovereign Infrastructure<br/>
<a href="https://terminal.veklom.com">https://terminal.veklom.com</a> · <a href="https://veklom.com/">https://veklom.com/</a> · Standard: VGS-004 (1.0.0-draft) · Last Reviewed: 2026-12-28
</div>
