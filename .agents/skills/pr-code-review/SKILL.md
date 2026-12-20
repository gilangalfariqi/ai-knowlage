---
name: pr-code-review
description: >-
  Use when reviewing pull requests, git diffs, or auditing changes before merge.
  Produces high-signal, zero-nitpick reviews focused on correctness, security
  boundaries, ADR/convention compliance, blast radius, and missing verification.
---

# High-Signal PR & Code Review

Review code like a principal engineer protecting production — not a linter. Never waste review comments on formatting or subjective style already enforced by ESLint/Prettier.

## Review Protocol

1. **Load Context First**:
   - Call `route_context` (or inspect `conventions/`, `decisions/`, and `known-issues/`) for the touched modules so every finding is grounded in the team's actual architecture.
2. **Audit in Priority Order**:
   - **P0 — Security & Data Integrity**: authz/authn gaps, missing input validation, SQL/command injection, path traversal, leaked secrets/PII, race conditions, partial writes without transactions.
   - **P1 — Correctness & Edge Cases**: null/empty/boundary inputs, timezone/encoding bugs, swallowed errors, broken error propagation, unintended state mutations.
   - **P2 — Blast Radius & Contracts**: breaking API/schema/type changes, unindexed queries or N+1 loops, missing migrations/rollbacks, ADR or convention violations.
   - **P3 — Maintainability & Tests**: over-abstraction (violating YAGNI), duplicated contracts, missing regression tests for bug fixes or critical branches.
3. **Actionable Finding Format**:
   - Cite exact `file:line`, explain the **concrete failure scenario** (how it breaks in production), and provide a minimal, drop-in fix.
   - Distinguish clearly between **Blocking (Must Fix)** and **Non-Blocking (Suggestion)**.
4. **Verification Check**:
   - Confirm tests actually assert behavior (not mocks of mocks) and that `typecheck`, `lint`, and `test` pass after the final edit.
