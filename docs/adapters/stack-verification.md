# Stack & Environment Verification Notes

> Verified on 2026-12-19 for Windows (`win32`) local environment.

## 1. Local Toolchain Observed

- **OS**: Windows
- **Node.js**: `v25.2.1` _(Non-LTS Current release)_
- **pnpm**: `10.26.0`
- **Git**: `2.47.0.windows.2` _(workspace `w:\ai-knowlage` is not yet initialized as a git repo)_

### Risk Note on Node.js `v25.2.1`

The brief specifies **Node.js LTS** (Section 4). While Phase 0 (pure TypeScript + Hono + MCP SDK) runs cleanly on Node `v25.2.1`, Phase 1 introduces `better-sqlite3` (a native C++ N-API addon). Prebuilt binaries for `better-sqlite3` on Windows primarily target active LTS versions (e.g., Node 22 LTS / Node 24 LTS). On Node 25, `pnpm install` may fall back to `node-gyp` compilation requiring Visual Studio Build Tools ("Desktop development with C++").

- **Recommendation**: Confirm before Phase 1 whether to switch to Node LTS (via `nvm-windows` / `fnm`) or ensure Visual Studio C++ Build Tools are installed.

---

## 2. SQLite + `sqlite-vec` on Windows (Verified in Phase 1)

- **`better-sqlite3` vs `node:sqlite`**: On Windows with Node `v25.2.1` (without Visual Studio C++ Build Tools), `better-sqlite3@13.0.3` fails install during `node-gyp rebuild`.
- **Verified solution**: Node.js built-in **`node:sqlite` (`DatabaseSync`)** provides synchronous SQLite + FTS5 + `allowExtension: true` with **zero native addon compilation**.
- **`sqlite-vec@0.1.9`** loads cleanly into `node:sqlite` on Windows (`SELECT vec_version()` -> `v0.1.9`), and `chunks_vec` virtual table creation succeeds. Loading remains wrapped in `try/catch` for fail-open degradation to FTS5 + symbol search.

---

## 3. `web-tree-sitter` & Maintained WASM Grammars (Verified in Phase 1)

- **ABI Compatibility Verified**:
  - `web-tree-sitter@0.27.3` failed with `getDylinkMetadata` on `tree-sitter-wasms@0.1.13`.
  - `web-tree-sitter@0.24.7` loaded TS/TSX/JS/PHP (ABI 14) but rejected Dart (ABI 15).
  - **`web-tree-sitter@0.25.10` + `tree-sitter-wasms@0.1.13`** loads and parses **all 5 priority languages** cleanly: `typescript` (ABI 14), `tsx` (ABI 14), `javascript` (ABI 14), `php` (ABI 14), and `dart` (ABI 15).
- Unsupported languages degrade automatically to the line/heading fallback chunker.
