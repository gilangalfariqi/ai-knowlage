---
name: systematic-debugging
description: >-
  Use whenever investigating a bug, failing test, runtime error, or unexpected
  behavior. Enforces root-cause analysis and minimal reproduction before editing
  code.
---

# Systematic Debugging Protocol

Never guess-and-patch. Find the root cause first, then make the smallest clean fix.

## 5-Step Loop

1. **Reproduce Reliably**: Capture the exact failing command, stack trace, or minimal test case.
2. **Read the Actual Evidence**: Inspect the exact failing line, types, and runtime data — do not assume what a library or API returns.
3. **Form One Hypothesis at a Time**: Narrow the fault boundary (input parsing vs DB query vs transport vs environment/OS quirk).
4. **Fix the Root Cause**: Patch the underlying defect, not the symptom (no arbitrary `setTimeout`, no silencing type errors with `as any`, no disabling lint rules).
5. **Lock In a Regression Test**: Add or tighten a test that fails before the fix and passes after, then re-run `typecheck`, `lint`, and `test`.
