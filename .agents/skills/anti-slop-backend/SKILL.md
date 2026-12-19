---
name: anti-slop-backend
description: >-
  Use when building or refactoring API routes, MCP tools, database queries,
  indexers, or services. Enforces strict boundary schemas, clean separation of
  pure domain logic from transport, and zero duplicated contracts.
---

# Anti-Slop Backend & API Engineering

Keep backend code boring, deterministic, strictly typed, and easy to test in isolation.

## Architecture Rules

1. **Single Source of Truth for Contracts**: Define request/response and tool schemas once in `packages/shared` (Zod) and reuse across daemon HTTP, MCP, CLI, and UI. Never duplicate types by hand.
2. **Thin Transport, Pure Core**:
   - HTTP routes (`Hono`) and MCP handlers only validate input, call `@ai-knowledge/core`, and format responses.
   - Core functions accept `db` / dependencies explicitly so they are trivially testable with `:memory:` SQLite.
3. **Strict Validation at Every Boundary**: Parse untrusted JSON, YAML, query params, and env vars with Zod (`safeParse`) and return structured `400` errors — never cast `as MyType` blindly on external input.
4. **Database Hygiene**:
   - Always use parameterized statements (never interpolate variables into SQL).
   - Wrap multi-step writes in explicit `BEGIN` / `COMMIT` / `ROLLBACK` transactions.
   - Keep migrations sequential and idempotent.
5. **No Silent Swallows**: Never write an empty `catch {}` unless it is an intentional, documented fail-open degradation (e.g., optional `sqlite-vec` or offline Ollama).
6. **Deterministic Outputs**: Sort lists and keep MCP `tools/list` order strictly stable to preserve client prompt caching.
