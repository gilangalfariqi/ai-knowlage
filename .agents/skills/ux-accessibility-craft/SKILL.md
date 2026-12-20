---
name: ux-accessibility-craft
description: >-
  Use when building, reviewing, or polishing interactive UI components, forms,
  navigation, tables, modals, or responsive layouts. Enforces WCAG 2.2 AA
  accessibility, keyboard-first ergonomics, clear feedback states, and low
  cognitive load.
---

# UI/UX & Accessibility Craft

Great interfaces feel effortless because every interactive state, keyboard path, and visual cue is intentional.

## Non-Negotiable UX Standards

1. **Keyboard-First & Focus Discipline**:
   - Every action reachable by mouse must be reachable via keyboard (`Tab`, `Enter`, `Space`, `Escape`, arrow keys in menus/palettes).
   - Visible focus rings (`focus-visible:ring-2`) on all interactive controls — never `outline-none` without a clear replacement.
   - Modals, drawers, and command palettes must restore focus on close and dismiss cleanly on `Escape` and backdrop click.
2. **Semantic HTML & ARIA Restraint**:
   - Use native `<button>`, `<a href>`, `<label htmlFor>`, `<nav>`, `<main>`, and `<table th scope>` before reaching for `role` or `div` click handlers.
   - Every icon-only button requires an explicit `aria-label` or `sr-only` text; dynamic status updates use `aria-live="polite"`.
3. **Complete State Coverage**:
   - Design all 4 states for every async view: **Loading** (layout-preserving skeleton, no jarring jumps), **Empty** (explains what goes here + primary next action), **Error** (actionable recovery message + retry), and **Success/Populated**.
   - Disable submit buttons while mutations are in flight and show clear inline progress to prevent double submissions.
4. **Visual Contrast, Density & Layout Stability**:
   - Meet WCAG 2.2 AA contrast (≥ 4.5:1 for normal text, ≥ 3:1 for large text and UI borders) in both light and dark modes.
   - Use `tabular-nums` / monospace for metrics, counters, timestamps, and IDs so numbers never jitter when values update.
   - Keep primary flows uncluttered: progressive disclosure for advanced settings, clear hierarchy of primary vs secondary actions, and responsive layouts without horizontal overflow.
