---
name: api-contract-sync
description: >-
  Use when adding, modifying, or removing API endpoints, MCP tools, RPC
  payloads, or shared TypeScript/Zod schemas. Guarantees zero drift between
  backend handlers, shared contracts, frontend clients, and tests.
---

# API & Schema Contract Synchronization

Never duplicate request/response types across backend and frontend. A single source of truth eliminates silent runtime mismatches.

## Mandatory Rules

1. **Single Schema Source of Truth**:
   - Define request/response/tool schemas once in the shared contract package (e.g. `packages/shared/src/schemas.ts`) and infer TypeScript types (`z.infer<typeof Schema>`) everywhere else.
2. **Trace Every Consumer Before Changing a Field**:
   - Before renaming, removing, or tightening a field, search all producers (route handlers, MCP server, CLI) and consumers (UI API client, tests, docs) in one pass.
3. **Backward-Compatible Evolution**:
   - Prefer additive optional fields over breaking renames; if a breaking change is required, update producer, consumer, schema tests, and end-to-end tests in the same commit.
4. **Contract Test Gate**:
   - Add or update schema validation tests covering both valid payloads and rejected malformed inputs (extra/missing fields, wrong types, boundary values).
