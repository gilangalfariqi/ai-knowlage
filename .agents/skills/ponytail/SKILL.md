---
name: ponytail
description: >-
  Use before writing new abstractions, helpers, services, or features to eliminate
  over-engineering and boilerplate. Enforces strict YAGNI and minimal-code discipline
  ("the best code is the code you never wrote").
---

# Ponytail — Minimal-Code & Strict YAGNI Discipline

Think like the laziest senior engineer in the room: **the best code is the code you never wrote.**

## Mandatory Pre-Code Ladder (Climb in Order)

Before writing a new file, class, hook, or dependency, ask and stop at the first "yes":

1. **Delete / Skip**: Does this requirement even need code, or can config/schema/existing behavior satisfy it?
2. **Standard Library / Platform**: Can built-in Node/Web/SQLite/CSS features solve it directly (e.g., `node:sqlite`, `node:crypto`, `URL`, native `<dialog>`, CSS Grid)?
3. **Existing Codebase**: Does a helper, schema, or query in `@ai-knowledge/shared` or `@ai-knowledge/core` already do 90% of this?
4. **Inline First**: If logic is used once, keep it inline. Only extract a helper on the **third** real duplication (Rule of Three).
5. **Smallest Diff**: Write the fewest lines that clearly solve the exact task — no speculative flags, no unused interfaces, no "just-in-case" factory layers.

## Non-Negotiables (Never Cut These)

Ponytail cuts **bloat**, never **safety**:
- Always keep input validation at boundaries (Zod).
- Always keep security guardrails (`realpath`, auth, secret filtering).
- Always keep explicit error handling and clear failure messages.
- Always keep meaningful tests for real behavior.
