---
name: anti-slop-frontend
description: >-
  Use when designing, building, or redesigning any React/Tailwind UI, page, or
  component. Prevents generic AI-slop templates and enforces crisp typography,
  intentional hierarchy, real UX states, and keyboard-first polish.
---

# Anti-Slop Frontend Craftsmanship

Ship interfaces that look engineered by a focused product designer — never a generic AI landing template.

## Banned Slop Patterns

- **No generic purple/blue neon gradients** or glassmorphism cards slapped onto empty space.
- **No cookie-cutter 3-column icon-card grids** with filler marketing copy.
- **No silent or half-baked states**: every async view must handle `loading` (skeleton/indicator), `empty` (actionable next step), and `error` (clear message + retry).
- **No hardcoded strings** scattered across JSX when an i18n file exists (centralize UI copy in `apps/ui/src/i18n/id.ts`).
- **No unstyled raw JSON dumps** when a structured badge, table, or collapsible diff communicates faster.

## Design Direction & Execution Rules

1. **Commit to a Clear Visual Identity**: For developer tools, prefer high-contrast neutral surfaces (`zinc`/`slate`), crisp 1px hairline borders, monospace (`font-mono`) for paths/IDs/tokens/metrics, and 1–2 restrained semantic accents (e.g., emerald for healthy/saved, amber for warnings/pending).
2. **Hierarchy & Density**: Make the primary datum readable in < 2 seconds. Put secondary metadata in muted smaller text. Respect desktop-first scanning rhythm.
3. **Explainability & Control**: Every automated decision shows *why*; every destructive or file-writing action shows a preview/diff before applying.
4. **Keyboard & Accessibility**: Support `Esc` to close modals, semantic `<label htmlFor>` on inputs, clear `:focus-visible` outlines, and working dark/light contrast.
5. **Audit First on Redesigns**: Inspect the current DOM/component before rewriting; preserve working state and contracts.
