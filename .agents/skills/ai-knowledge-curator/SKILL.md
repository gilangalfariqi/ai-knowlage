---
name: ai-knowledge-curator
description: Maintain high Knowledge Health scores by resolving doc drift, splitting oversized docs, curating Inbox proposals, and turning repeated escalations into concise vault conventions.
---

# AI Knowledge Curator

## When to Use
- When Knowledge Health drops below 80/100, during weekly maintenance, or after a major refactor.

## Curation Workflow
1. **Run Full Audit**: Trigger `full_audit` from the Automation page or `aik digest` from CLI.
2. **Fix Drift First (Highest Impact)**: Update or remove broken file path references in vault docs so agents never route to deleted files.
3. **Close Escalation Gaps**: Review recurring escalated tasks in `AI Suggestions` and draft concise `conventions/<project>-<topic>.md` docs (< 300 lines) with clear `read_when` triggers.
4. **Keep Files Lean**:
   - Keep `AGENTS.md` <= 150 lines.
   - Keep every vault doc <= 300 lines with a 3–5 line TL;DR at the top.
5. **Reindex & Validate**: Run `aik index-vault` and `aik validate` after edits to confirm zero schema, secret, or duplicate errors.
