---
name: adr-writer
description: >-
  Use when a significant technical or architectural decision is made during
  design, implementation, or review. Captures a concise, evidence-backed ADR
  into the Knowledge Vault (decisions/) so agents and teammates never revisit
  settled trade-offs.
---

# Architecture Decision Record (ADR) Writer

Capture the **why** behind non-trivial choices while the context is fresh. A good ADR saves hours of repeated debate and prevents future agents from undoing deliberate constraints.

## When to Write an ADR

- Choosing or replacing a core dependency, database, protocol, or auth mechanism.
- Introducing a repo-wide convention, security boundary, or data-model constraint.
- Accepting a deliberate trade-off (e.g. deterministic local FTS over cloud embeddings).

## Required Structure

Use valid frontmatter (`type: decision`, `status: proposed`, `applies_to`, `tags`, `summary`, `verified_by`) and keep the body tight (< 120 lines):

1. **Context**: What problem, constraint, or failure forced a decision right now?
2. **Decision**: One clear statement of what we chose.
3. **Alternatives Considered**: 2–3 rejected options with concrete reasons why they were not chosen.
4. **Consequences**: Both positive outcomes and accepted downsides/risks.
5. **Verification**: Command, benchmark, or test proving the chosen approach works (`verified_by`).

## Workflow

- Check existing `decisions/` via `search_knowledge` first so you supersede (`supersedes: <old-id>`) instead of duplicating.
- Submit via `propose_entry` (never bypass human review) or `aik publish --branch docs/adr-<slug>`.
