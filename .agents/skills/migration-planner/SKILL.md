---
name: migration-planner
description: >-
  Use for L4 tasks involving database schema migrations, framework upgrades,
  breaking refactors, or cross-module rewrites. Enforces expand-and-contract
  phasing, explicit rollback plans, and incremental verification gates.
---

# Safe L4 Migration & Refactor Planner

Large changes fail when they combine schema, contract, and behavior changes in one irreversible leap. Always split migrations into small, reversible steps.

## Mandatory Planning Steps

1. **Confirm Scope & Blast Radius**:
   - Call `route_context` (respect `needs_confirmation: true` for L4) and map all affected callers, schemas, and tests before editing.
2. **Use Expand-and-Contract**:
   - **Expand**: Add new columns, fields, or endpoints alongside existing ones (backward-compatible).
   - **Migrate / Dual-Write**: Backfill data and switch readers/consumers incrementally.
   - **Verify**: Run tests, typecheck, and targeted smoke checks on real fixtures.
   - **Contract**: Remove deprecated paths only after all consumers are verified on the new contract.
3. **Define Rollback Before Execution**:
   - Document how to revert code and data safely if verification fails halfway.
   - Never run destructive `DROP`/`DELETE` or irreversible file rewrites without an explicit backup or rollback step.
4. **Checkpoint Every Phase**:
   - Each phase must leave the repo compiling and passing `typecheck`, `lint`, and `test`.
