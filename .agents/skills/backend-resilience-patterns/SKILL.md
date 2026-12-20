---
name: backend-resilience-patterns
description: >-
  Use when designing or hardening backend services, APIs, background jobs,
  database access, or external HTTP integrations. Enforces idempotency,
  timeouts, transactional safety, query efficiency, and structured errors.
---

# Backend Resilience & Production Patterns

Production backends fail at boundaries: slow upstreams, retried requests, partial writes, and unbounded queries. Design every boundary to fail safely and recover cleanly.

## Core Patterns

1. **Idempotency & Safe Retries**:
   - Make mutating endpoints and webhook/queue consumers idempotent via an explicit idempotency key or unique natural constraint so retried requests never duplicate side effects.
   - Wrap external calls with explicit timeouts (`AbortSignal.timeout`), bounded retries with exponential backoff + jitter, and retry only on transient errors (`429`, `502`, `503`, `504`, network resets).
2. **Transactional Integrity**:
   - Group multi-table or multi-step state mutations in a single database transaction (`BEGIN ... COMMIT / ROLLBACK`).
   - Never hold a DB transaction open across external network I/O; commit local state first or use an outbox/job table.
3. **Query & Memory Discipline**:
   - Enforce pagination limits (`limit` / cursor) on every list endpoint; never return unbounded table scans.
   - Eliminate N+1 queries with batch `IN (...)` lookups or joins, and ensure `WHERE` / `ORDER BY` hot paths have matching indexes.
4. **Structured Error Contracts & Observability**:
   - Map domain errors to consistent HTTP/RPC status codes (`400` validation, `401/403` auth, `404` missing, `409` conflict, `429` rate limit, `500` unexpected) without leaking stack traces or internal SQL to callers.
   - Emit structured logs with correlation/request IDs and latency, redacting tokens, passwords, and PII before logging.
