---
name: gemini-telemetry-tracker
description: Track Gemini and AI agent model usage, input/output tokens, latency, and cost in real time inside the local AI Knowledge Studio dashboard.
---

# Gemini & AI Telemetry Tracker

## When to Use
- When connecting a Gemini API workflow, script, or coding session to AI Knowledge.
- When monitoring real-time token consumption, model selection, latency, and estimated API cost across projects.

## Core Rules
1. **Never hardcode or expose `GEMINI_API_KEY`** in frontend code, vault docs, or git commits. Always pass it via environment variable (`GEMINI_API_KEY`) to the local daemon (`aik serve`).
2. **Always prefer deterministic context routing first** (`route_context` + `read_range`) before sending large prompts to Gemini so input token usage stays 65–80% lower.
3. **Log exact usage metadata** whenever calling Gemini APIs programmatically:
   - Endpoint: `POST http://127.0.0.1:4317/api/telemetry/ai`
   - Header: `Authorization: Bearer <token from ~/.ai-knowledge/token>`
   - Body: `{ "provider": "gemini", "model": "gemini-2.5-flash", "source": "script", "project": "<name>", "inputTokens": 1200, "outputTokens": 350, "latencyMs": 820 }`
4. **Live verification**: Use `POST /api/telemetry/gemini-ping` or the **Live AI & Gemini Tracker** card on the Dashboard (auto-refreshes every 5s) to inspect active model metrics and MCP token savings side-by-side.
