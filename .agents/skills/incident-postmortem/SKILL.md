---
name: incident-postmortem
description: >-
  Use after resolving a non-trivial bug, outage, CI failure, or environment
  gotcha. Turns the debugging session into a verified known-issue or runbook
  entry in the Knowledge Vault so neither humans nor agents repeat the same
  investigation.
---

# Incident & Bug Postmortem Capture

Every painful bug fixed without documentation is a tax you will pay twice. Capture the exact symptom, root cause, and verification command in under 5 minutes.

## Required Sections

1. **Symptom & Trigger**: Exact error message, stack signature, or reproduction condition (keep exact strings searchable for FTS5).
2. **Root Cause**: The underlying mechanism — never stop at the surface symptom.
3. **Fix / Mitigation**: Concrete code, config, or operational steps that resolve it.
4. **Non-Applicable Scope**: When this fix should *not* be applied.
5. **Verification (`verified_by`)**: Exact command + observed output proving the fix works (e.g. `pnpm test -> 55/55 passed (2026-12-20)`).

## Guardrails

- Strip all secrets, tokens, internal IPs, customer emails, and raw credentials before saving.
- Save as `type: known-issue` or `type: runbook` with `status: proposed` via `propose_entry` so a reviewer can verify and promote it.
