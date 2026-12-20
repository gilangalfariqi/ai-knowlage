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

1. **18 Modular Engineering Skills (`skills/`)**:
   - **Context & Knowledge Workflow**: `ai-knowledge-router`, `ctx`, `wrap`, `adr-writer`, `incident-postmortem`.
   - **Security & Edge Hardening**: `security-hardening` (local-first loopback, `realpath`, prompt-injection defense), `cloudflare-edge-security` (WAF/rate limits, Zero Trust Access JWT, CSP/HSTS, Turnstile, SSRF & HMAC webhooks).
   - **Code Review, DX & Architecture**: `pr-code-review` (high-signal, zero-nitpick PR review), `ponytail` (strict YAGNI), `migration-planner` (safe L4 expand-and-contract), `api-contract-sync` (zero-drift shared schemas).
   - **Frontend, Backend, Testing & Performance**: `anti-slop-frontend`, `ux-accessibility-craft` (WCAG 2.2 AA & keyboard-first ergonomics), `anti-slop-backend`, `backend-resilience-patterns` (idempotency, timeouts, transactions), `systematic-debugging`, `tdd-verification`, `perf-profiler`.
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
