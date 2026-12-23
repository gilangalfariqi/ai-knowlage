---
name: release-readiness-qa
description: Comprehensive production release gate covering security hygiene, performance checks, automated tests, data contract verification, and rollback readiness.
---

# Release Readiness QA

## When to Use
- Before merging to `main`, building a release APK/bundle, or deploying to production.

## Mandatory Release Gates
1. **Static & Automated Quality**:
   - Typecheck, linter, and unit/widget/integration tests must pass 100% with zero skipped critical checks.
2. **Security & Privacy Audit**:
   - Zero hardcoded secrets, tokens, or debug bypasses in source or build artifacts.
   - Sensitive data redacted from production logs; no raw DB columns or stack traces leaked to end-user UI.
   - RBAC boundaries verified for every role (Admin, Technician/Staff, End-User).
3. **Performance & Resilience**:
   - Verify slow-network timeouts, idempotent retries, graceful offline states, and no memory leaks on timers/listeners.
4. **Rollback Plan**:
   - Confirm clean git tag/commit reference and document any schema or environment variable changes required by ops/backend.
