---
name: ai-knowledge-suite
description: >-
  Local-first Context Brain & Anti-Slop Skill Suite for AI coding agents. Routes
  minimal deterministic context (zero LLM tokens), bridges Claude Desktop (.mcpb)
  and Antigravity/IDE agents via MCP, enforces YAGNI (ponytail), anti-slop FE/BE,
  security hardening, and Git PR knowledge governance.
---

# AI Knowledge — Context Router & Engineering Skill Suite

A complete, offline-first skill and MCP toolkit that cuts agent token waste by ~65–80% while enforcing senior engineering craftsmanship across solo and team workflows.

## What Is Included in This Bundle

1. **10 Modular Engineering Skills (`skills/`)**:
   - `ai-knowledge-router` — Deterministic L0–L4 context routing before reading files.
   - `ctx` — `/ctx <task>` kickoff workflow (loads active briefs + routed context).
   - `wrap` — `/wrap` end-of-task capture into human-reviewed Inbox.
   - `ponytail` — Strict YAGNI & minimal-code ladder (_the best code is the code you never wrote_).
   - `anti-slop-frontend` — Bans generic AI UI templates; enforces crisp hierarchy & real UX states.
   - `anti-slop-backend` — Strict Zod boundary validation, pure domain core, parameterized SQL.
   - `security-hardening` — Localhost binding, `realpath` containment, secret/PII & prompt-injection defense.
   - `systematic-debugging` — Root-cause-first 5-step debugging loop.
   - `tdd-verification` — Evidence-before-claims test & check gate.
   - `perf-profiler` — Measure-first benchmarking & I/O waterfall elimination.
2. **Claude Desktop 1-Click Extension (`bundles/ai-knowledge.mcpb`)**:
   - Install directly via Claude Desktop → Settings → Desktop app → Advanced → Install Extension.
3. **Turnkey Stack Policies & Team Governance Templates (`templates/`)**:
   - `knowledge-doc.md` — Evidence-backed document template (`verified_by`, `applies_to`, lifecycle).
   - `policy-nextjs.yaml`, `policy-laravel.yaml`, `policy-flutter.yaml` — Ready-to-use router policies.
   - `vault-ci-validate.yml` — GitHub Actions CI gate running `aik validate` on vault PRs.
4. **Verified Setup Guides (`references/`)**:
   - `antigravity.md`, `claude-desktop.md`, `quickstart.md`.

## Quick Usage for Agents

1. **Before any coding task**: call `route_context(task, project, hints?)` (or run `aik route "<task>" --project <name> --json`).
2. **Read only planned ranges**: use `read_range` (pass `plan_id`) and `get_doc`; escalate via `escalate_context` instead of scanning the repo.
3. **Apply engineering craft**: activate `ponytail`, `anti-slop-frontend`, `anti-slop-backend`, and `security-hardening` as relevant.
4. **Capture verified lessons**: run `/wrap` (`propose_entry` with `verified_by` evidence) → review in Inbox or publish via `aik publish --branch <name>`.
