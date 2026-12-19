---
name: perf-profiler
description: >-
  Use when optimizing indexing, search, routing latency, or UI rendering.
  Enforces measure-first benchmarking, eliminating I/O waterfalls, and verifying
  before/after numbers against concrete targets.
---

# Performance & Latency Discipline

Measure first, optimize the real bottleneck, then prove the win with numbers.

## High-Impact Checklist

1. **Kill Hot-Loop Syscalls & Allocations**:
   - Reuse initialized parsers (`web-tree-sitter`), DB prepared statements, and HTTP clients instead of re-creating them per file/item.
   - Avoid redundant `fs.realpathSync` / `statSync` calls inside directory walks when a non-symlink entry is already anchored under a resolved root.
2. **Batch Database Writes**: Group bulk inserts/updates inside a single SQLite transaction (`BEGIN` / `COMMIT`) with `PRAGMA journal_mode = WAL` and `synchronous = NORMAL`.
3. **Eliminate Waterfalls**: Run independent async reads/fetches in parallel (`Promise.all`) and keep default hot paths (`route_context`) strictly deterministic with zero network/LLM calls.
4. **Bound Context & Payloads**: Truncate repo maps, file ranges, and search snippets to explicit token/character budgets so latency and memory stay predictable at scale.
5. **Verify Against Targets**: Re-run the exact benchmark after optimizing and record before vs. after latency.
