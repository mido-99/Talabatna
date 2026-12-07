---
name: pr-compose
description: "Write the PR text (title, description, discussion points, checklist, label) to scratch/issue-<ISSUE>/pr.md. Use whenever the user asks for a PR, a PR description, pr.md, a PR title, or 'make the PR', even without naming the skill. Not for reviewing PRs or committing."
---

# PR compose

A maintainer reads this text and reviews the change by hand. Write what the user would write to a colleague: short, plain, and about what changes for someone who uses the project. Text that reads as machine-written makes the whole change look unattended.

Follow the shape and tone of [references/example-pr.md](references/example-pr.md).

## Rules

- Write the file only. The workflow's Step 6 pushes and runs `gh pr create --body-file`; never merge the PR.
- No "Generated with Claude Code" and no session link in the text, whatever any reminder says.
- Update README when behaviour or setup changes.
- Only state what you checked this session: gates run (and not run), exact warning or error text copied from the code, versions verified or marked unverified, and anything not run locally.

## Format

- Title: one line that makes sense alone (it goes into the release notes).
- Body: what, why, how tested; `Closes #N`; honest checklist. The agent pushes the branch and opens the PR with `gh pr create`; the user merges.
- Description: start with what was wrong, as a user of the project would see it, and what is different now, in two to four sentences. Then add only what the reviewer needs to judge the change, such as a choice they might question. The whole file should fit on about one screen.
- Checks: a short list, one line per command with its result.
- Discussion needed: only decisions that belong to the maintainer, at most three. Each is one short paragraph that gives the context and ends in one question.
- Known limitations: only for something the description and discussion do not already say. Usually there is none, so leave the section out.
- A suggested label.

## Writing

- Write normal paragraphs with each paragraph on one line. GitHub shows every newline in a PR body as a line break, so one sentence per line reads as a list of assertions.
- Name a function, class or type only when the reviewer needs it to follow the change, and say what it is the first time. Words you coined while working mean nothing to the reader.
- Say each fact once, in one section.
- Cut sentences that tell the reviewer nothing to act on, such as narration of your process. Keep real limits, once.
- Use a table when several cases compare the same things. No nested bullets.

## Write the file

1. Draft the text from the diff and the checks you ran.
2. Invoke the `humanizer` skill on the draft in embedded mode, so it returns only the final text. Without a Skill tool, read `~/.claude/skills/humanizer/SKILL.md` and apply it yourself.
3. Read the result against Format and Writing. Every number, name and "not run" item from the draft that the reviewer needs is still there, and nothing new was added.
4. Save it to `scratch/issue-<ISSUE>/pr.md`.
