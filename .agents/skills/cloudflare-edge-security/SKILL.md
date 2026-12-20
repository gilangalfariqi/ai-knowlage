---
name: cloudflare-edge-security
description: >-
  Use when building, deploying, or hardening web apps, APIs, Cloudflare Workers,
  Pages, R2/KV/D1, or edge middleware. Enforces Cloudflare-grade edge security:
  WAF/rate limiting, Zero Trust, CSP/HSTS headers, Turnstile, SSRF defense,
  signed webhooks, and secret hygiene.
---

# Cloudflare & Edge Security Hardening

Design every public-facing endpoint and edge worker assuming automated scanners, credential stuffing, and SSRF probes will hit it within minutes of deployment.

## Mandatory Edge Security Controls

1. **Origin Protection & Network Boundaries**:
   - Never expose origin servers directly when behind Cloudflare; enforce Authenticated Origin Pulls (mTLS) or Cloudflare Tunnel (`cloudflared`) so attackers cannot bypass WAF/DDoS rules.
   - Lock admin panels, staging environments, and internal dashboards behind Cloudflare Access (Zero Trust) and verify the `Cf-Access-Jwt-Assertion` JWT signature on the backend — never trust client-supplied identity headers.
2. **Strict Response Security Headers**:
   - Set `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY` (or `frame-ancestors 'none'` in CSP).
   - Ship an explicit `Content-Security-Policy` with nonces or hashes instead of `'unsafe-inline'` / `'unsafe-eval'`.
3. **Abuse, Bot & Rate-Limit Defense**:
   - Enforce tiered rate limiting at the edge on auth (`/login`, `/signup`, `/reset-password`), token, webhook, and expensive AI/search endpoints.
   - Gate high-value forms with Cloudflare Turnstile and **always verify the token server-side** via `siteverify` before mutating state.
4. **Workers, Bindings & Secret Hygiene**:
   - Store secrets via `wrangler secret put` (never in `wrangler.toml`, `vars`, or client bundles).
   - Scope R2/KV/D1 bindings to least privilege; generate short-lived presigned URLs for private R2 objects and validate `Content-Type` + size limits on uploads.
   - Use `crypto.subtle.timingSafeEqual` for webhook HMAC signatures (Stripe, GitHub, Cloudflare webhooks) and reject stale timestamps to prevent replay attacks.
5. **SSRF & Open Redirect Prevention**:
   - When an edge worker fetches user-influenced URLs, allowlist exact hostnames/schemes (`https:`), block private/link-local/metadata IP ranges, and disable automatic redirects or re-validate every hop.
   - Validate redirect targets against relative paths or an explicit allowlist of trusted origins.
