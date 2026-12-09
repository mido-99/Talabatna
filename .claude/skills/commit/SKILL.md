---
name: commit
description: Create git commits for changes made during the session.
disable-model-invocation: true
---

# Commit Changes

## Process:

1. **Think about what changed:**
   - Run `git status` to see current changes
   - Run `git diff` to understand the modifications
   - Consider whether changes should be one commit or multiple logical commits

2. **Plan your commit(s):**
   - Identify which files belong together
   - Draft clear, descriptive commit messages
   - Use imperative mood in commit messages
   - Focus on why the changes were made, not just what

3. **Present your plan to the user:**
   - List the files you plan to add for each commit
   - Show the commit message(s) you'll use
   - Ask: "I plan to create [N] commit(s) with these changes. Shall I proceed?"

4. **Execute upon confirmation:**
   - Run `GATES` (see `/workflow-talabatna`); where a tool is missing say "not run" instead of claiming a pass. Fix failures at the cause; never skip hooks. Before any push, also run `.claude/skills/commit/secret-scan.sh`.
   - Use `git add` with specific files (never use `-A` or `.`)
   - Create commits with your planned messages
   - Show the result with `git log --oneline -n [number]`

## Important:
- Plain imperative subject (`Add list sorting`); no type prefix.
- No Co-Authored-By and no Generated-with lines.
