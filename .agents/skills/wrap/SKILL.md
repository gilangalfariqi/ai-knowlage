---
name: wrap
description: >-
  Wrap up a completed task in "ai-knowledge" by summarizing key architectural lessons or conventions and proposing them to the AI Knowledge Inbox.
---

# /wrap — Capture Lessons to Inbox (ai-knowledge)

1. Summarize concise, reusable lessons learned (new conventions, ADRs, gotchas, or pitfall fixes) from the task.
2. For each worthwhile lesson, call `propose_entry` with `project: "ai-knowledge"`, `type`, `title`, `body_md` (starting with a 3-5 line TL;DR), `tags`, and `sources`.
3. Remind the user that proposals await human approval in the AI Knowledge Inbox.
