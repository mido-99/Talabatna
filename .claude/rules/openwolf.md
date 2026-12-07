---
description: OpenWolf protocol enforcement, active on all files
globs: **/*
---

- To locate a symbol or file, run `openwolf find <name>` BEFORE the Grep or Glob tool, even though those tools exist (ranked shortlist, under 1k tokens). For one file's description and symbol ranges: `openwolf find --file <path>`. Run it inside the checkout or worktree you are editing. Use Grep for file contents, or when `find` misses. Never read .wolf/anatomy.md whole; it is an index. Anatomy is otherwise optional; do not force a scan before ordinary work.
- Retrieve relevant cerebrum knowledge on demand (check the Do-Not-Repeat list before generating code); save substantive preferences and recurring root causes, updating existing entries rather than duplicating them. Update cerebrum.md immediately after a user correction, and whenever you hit a gotcha or convention a fresh session would not guess; before finishing a task, write the entry or state "no new learnings".
- With active OpenWolf hooks, leave anatomy and automatic action bookkeeping to the hooks. In manual mode, keep only useful task summaries.
- Search known fixes when relevant. Record established root causes; repeated edits alone are not proof of a bug.
- Read `.wolf/STATUS.md` on resume as a starting point. Keep it compact and current; link detailed evidence. Historical observations are not current verification results.
