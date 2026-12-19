---
name: tdd-verification
description: >-
  Use when implementing features or fixes to enforce evidence-based completion.
  Requires targeted tests and fresh passing verification outputs before claiming
  any task is done.
---

# TDD & Evidence-First Verification

Never claim "done", "fixed", or "passes" without fresh command output proving it.

## Workflow

1. **Define Acceptance First**: State the exact observable behavior and edge cases before editing.
2. **Test the Real Behavior**: Prefer real in-memory SQLite, real HTTP/stdio transports, and real user interactions over brittle mocks that only test implementation details.
3. **Cover Failure & Boundary Cases**: Always test invalid inputs, empty states, permission denials (`401`/`403`), and fail-open degradation paths.
4. **Verification Gate Before Reporting**:
   - `pnpm build` passes across all workspace packages.
   - `pnpm typecheck` passes with 0 errors.
   - `pnpm lint` passes with 0 errors and 0 warnings.
   - `pnpm test` passes with 0 skipped/failing tests.
5. **Report Exact Numbers**: Cite real test counts, timings, and verified behavior — never approximate or extrapolate.
