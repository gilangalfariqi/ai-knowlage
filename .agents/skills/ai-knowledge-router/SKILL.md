---
name: ai-knowledge-router
description: >-
  Use at the start of ANY coding task (bug fix, feature, refactor, review) in project "ai-knowledge"
  before reading or searching multiple files. Enforces deterministic context routing via AI Knowledge MCP.
---

# AI Knowledge Context Router (ai-knowledge)

## Steps

1. Call `route_context` with `project: "ai-knowledge"`, the user's `task`, and any known `hints` (file paths or stack trace).
2. Read only the files/ranges in `read` using `read_range` (always pass `plan_id` for telemetry) and any listed `knowledge` docs via `get_doc`.
3. Never open paths listed in `skip`.
4. If a required symbol or import is missing, call `escalate_context(plan_id, reason)` instead of broad repo searches.
5. If `needs_confirmation` is `true`, stop and ask the user for confirmation before expanding scope.
6. Only browse the web when `web.needed` is `true`.
