---
name: ctx
description: >-
  Start a task in "ai-knowledge" with minimal, routed context by calling route_context and loading any active brief.
---

# /ctx — Routed Task Kickoff (ai-knowledge)

1. Call `list_briefs(project="ai-knowledge")` if the task references a brief, and load it with `get_brief(id)`.
2. Call `route_context(task, project="ai-knowledge", hints?)` FIRST.
3. Follow the returned `read` ranges (`read_range` with `plan_id`) and `knowledge` docs (`get_doc`).
4. Proceed with implementation and verification once the planned context is loaded.
