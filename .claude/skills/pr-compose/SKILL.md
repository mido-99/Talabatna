---
name: pr-compose
description: "Write the PR text (title, problem, what we did, examples, decisions for the user) to scratch/issue-<ISSUE>/pr-<PR_SLUG>/pr.md. Use whenever the user asks for a PR, a PR description, pr.md, a PR title, or 'make the PR', even without naming the skill. Not for reviewing PRs or committing."
---

# PR compose

Write the PR for the user's own project so they can scan it in a minute. Follow [references/example-pr.md](references/example-pr.md).

## Output

Write `scratch/issue-<ISSUE>/pr-<PR_SLUG>/pr.md` (or `scratch/<branch-slug>/pr.md` with no issue) and nothing else. Step 6 of `/workflow-talabatna` pushes it and opens the PR; never merge. No Claude attribution or session link.

## Shape

- `# <title>`: one plain line that makes sense alone.
- `## The problem`: one to three sentences, as someone using the app would see it.
- `## What we did`: one bullet per feature, a **bold name** and a short line. No file lists.
- `## Examples`: only when visible text changed. Put each Arabic line on its own `>` quote line.
- `## For you`: only decisions to confirm or setup the user must do, one bullet each.
- Last line: `Closes #N` if this PR finishes the issue's last ticket, else `Refs #N`.

## Rules

- One fact per bullet, said once.
- Name a file or function only when the reader needs it, with a few words on what it is.
- No checks, labels, checklists or process narration.
- Say only what is true of the diff. Update the README if setup changes.

## Steps

Draft from the diff, the plan and the tickets. Run `humanizer` in embedded mode. Check the result against Shape. Save it.
