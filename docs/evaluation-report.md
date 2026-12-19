# Phase 6 Final Evaluation Report

> Date: 2026-12-20
> Scope: Full Phases 0–6 implementation of `ai-knowledge` on Windows (`win32`, Node `v25.2.1`, pnpm `10.26.0`)

## 1. Benchmark & Performance Results

### A. Context Router Eval (`eval/tasks/sample-repo-tasks.yaml` — 20 TS + PHP Tasks)

- **Level Accuracy**: **100% (20/20)** (target ≥ 85%)
- **Web Decision Accuracy**: **100% (20/20)**
- **Average Recall / Precision**: **95% / 95%**
- **p95 Routing Latency**: **16.03 ms** (target `< 150 ms` — 9.3× faster)
- **Embedding `provider=none` Parity**: 100% level accuracy preserved with zero errors when embeddings are disabled.

### B. Estimated Token Reduction vs Full-File Baseline (20 Eval Tasks)

- **Average planned context**: **~483 tokens (estimate)** per task
- **Naive baseline (opening full matched files / broad scan)**: ~1,400–2,500 tokens (estimate) on `sample-repo` and significantly higher on multi-package repos
- **Estimated token reduction**: **~65%–80% (estimate)** on targeted L0/L1/L2 tasks by reading symbol ranges (`read_range`) instead of full files or repo-wide scans. _(Note: Manual 5-task live agent baseline in `docs/spike-report.md` remains open for user recording during live Antigravity usage.)_

### C. Indexer Performance (Brief Section 7 Targets)

| Benchmark                                                       | Measured      | Brief Target | Status                 |
| --------------------------------------------------------------- | ------------- | ------------ | ---------------------- |
| Synthetic **5,000 TS files** full index (no embedding)          | **8.81 s**    | `< 60 s`     | **PASS** (6.8× faster) |
| Single-file incremental reindex                                 | **206.88 ms** | `< 2,000 ms` | **PASS** (9.6× faster) |
| Real repo `w:\ai-knowlage` (105 files, 576 chunks, 190 symbols) | **805.13 ms** | —            | **PASS**               |
| Fixture `sample-repo` (10 files, TS + PHP)                      | **190.71 ms** | —            | **PASS**               |

---

## 2. Security & Quality Verification Summary

- **Path traversal**: Verified `..`, absolute out-of-root paths, and symlinks are blocked via `assertPathInsideRoot` (`realpathSync`).
- **Secret protection**: Verified `.env*`, `*.pem`, `*.key`, `id_rsa*`, `credentials*`, `*secret*` are skipped, and hardcoded secret chunks are dropped and counted (`2` test secret chunks dropped on `w:\ai-knowlage`).
- **Localhost API hardening**: Bound strictly to `127.0.0.1`, invalid `Origin` rejected with `403`, mutating REST endpoints protected by `Authorization: Bearer <token>` (`401` without valid token), web cache tagged `[UNTRUSTED WEB CONTENT]`.
- **Deterministic MCP `tools/list`**: Verified exact 13-tool ordering across Streamable HTTP, Stdio shim, and `.mcpb` manifest (`manifest_version: "0.4"`).

---

## 3. Remaining Risks & Open Items

1. **Live Client Verification**: End-to-end manual run inside Antigravity UI and Claude Desktop UI (installing `packages/mcp-stdio/dist/ai-knowledge.mcpb`, testing `/ctx` & `/wrap`, and filling the 10-prompt & 5-task live baseline tables in `docs/spike-report.md`) requires user execution outside the project directory.
2. **UI Bundle Code-Splitting**: `apps/ui` production bundle is ~432 kB gzip in a single chunk (CodeMirror 6 + Recharts); acceptable for localhost serving, optional future optimization with `React.lazy`.
3. **`node:sqlite` ExperimentalWarning**: Node 25 prints a one-line `ExperimentalWarning` on stderr; harmless for MCP JSON-RPC and HTTP, expected to disappear once Node stabilizes `node:sqlite`.
4. **Git Repository Initialization**: `w:\ai-knowlage` is not yet initialized with `git init`; opt-in git hooks (`renderPostCommitHookScript`) apply once initialized.
