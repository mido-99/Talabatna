---
name: workflow-talabatna
description: "Steps 0-6 for one talabatna ticket - git worktree off the PR branch, OpenCode implements, reviews and guards, land by fast-forward, then after the last ticket a whole-branch debate review (main, challenger, final call) then the PR, pushed and opened with gh (never merged). Normally run by the subagent that /orchestrate-talabatna dispatches (\"/workflow-talabatna ticket 01\"); use directly to run one ticket yourself instead of orchestrate-opencode in this repo."
---

# Workflow: one ticket through OpenCode (talabatna)

This is `~/.claude/skills/orchestrate-opencode/SKILL.md` specialised for this repo. You orchestrate and review; OpenCode writes the code. Each ticket gets its own worktree, so a bad run is discarded, not repaired. CONTRIBUTING.md and the `.claude` skills win on conflict; the main checkout stays on its branch and branch work happens only in worktrees.

- **References** (absolute paths, read each when a step needs it, not before): `~/.claude/skills/orchestrate-opencode/references/config.md` lanes, timeouts, test env, skill paths · `~/.claude/skills/orchestrate-opencode/references/reviewer-briefs.md` Steps 2 and 6, with its prompts in `~/.claude/skills/orchestrate-opencode/references/final-review/` · `~/.claude/skills/orchestrate-opencode/references/recovery.md` Step 3 and hygiene · `~/.claude/skills/orchestrate-opencode/references/openwolf.md` repos with `.wolf/`.
- **Lanes:** a lane names a model; this file names lanes only. Before a run, `node "$HOME/.agents/skills/delegate-setup/scripts/config.mjs" load` must list every lane in `config.md`.
- **Discipline:** re-read a step when you start it; never skip or merge steps. Each step ends with `Step N done: <few words>`; those lines are the gate.

## Variables

- `TICKET` (`01-short-name`), `ISSUE` (`12`), `PR_BRANCH` (`feat/12-short-name`, the branch of the ticket's PR group), `PR_SLUG` (`PR_BRANCH` without `feat/`), `TICKET_FILE` (`scratch/issue-N/issues/01-....md`, absolute). `BASE` = `PR_BRANCH`, `TICKET_BRANCH` = `PR_BRANCH-TICKET`. Ask the user if any is unclear.
- `ROOT=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")` is the main checkout (normally `D:/code/Talabatna`), even from inside a worktree. Re-derive it per command; `.worktrees/` and `scratch/` paths are under it.
- `ENV`: `CI=1` Prefix every worktree command with it.
- `PYTEST`: `pnpm exec vitest run --maxWorkers=4` (with `ENV`). Keep the fixed worker count; never raise it or run unbounded.
- `GATES`: `pnpm exec eslint <changed files>`, `pnpm exec prettier --check <changed files>`, and `pnpm exec tsc --noEmit` (the type check always covers the whole project) (with `ENV`, on the changed files per ticket).
- `CODE_SKILLS`: `GLOSSARY.md`, `docs/adr/0001-no-accounts-family-link.md`, `docs/adr/0002-offline-first-additive-merge.md`, `PRODUCT.md`, and `.impeccable/surfaces/src-app-tsx.md` (the visual direction; UI work also follows `/impeccable`).
- Report gates honestly: quote real tool output, write "not run: <why>" for a tool this machine lacks, and never call a combined gate (`make validate`) passed unless it ran whole.

## 0. Setup

**Goal:** isolated worktree on `TICKET_BRANCH` with a working test and lint env.

- If `.worktrees/TICKET` exists, resume it. Otherwise:
  ```bash
  ROOT=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
  cd "$ROOT"
  git remote get-url origin
  git fetch origin
  git rev-parse --verify PR_BRANCH || git branch --no-track PR_BRANCH origin/main
  (cd "$ROOT" && CI=1 pnpm install --frozen-lockfile)
  git worktree add -b TICKET_BRANCH "$ROOT/.worktrees/TICKET" BASE
  ```
- Run `wolf-sync in` inside the worktree (`openwolf.md`). The hooks live in the root's `.claude/settings.local.json`, which is not copied, so no worker runs hooks in a worktree.
- Prove the env uses the worktree's code: `cd "$ROOT/.worktrees/TICKET" && CI=1 pnpm install --frozen-lockfile --prefer-offline && node -p "process.cwd()"`. The printed path must be under `.worktrees/TICKET`; if it is `$ROOT`'s, stop and fix it.
- From here, run every subagent, edit and tool call inside `$ROOT/.worktrees/TICKET`.

**Exit:** `Step 0 done: <few words>`

## 1. Execute

**Goal:** OpenCode implements the ticket and reports test and lint output.

- Dispatch with `/opencode-delegate --lane impl --cd <worktree> --idle-timeout IDLE_TIMEOUT`. Run `relay.mjs` itself as the Bash call with `run_in_background: true`; never wrap it in `nohup` or `&`.
- The brief names, as absolute paths under `$ROOT` (untracked and git-excluded files are not in the worktree): the ticket file and `CODE_SKILLS` (`scratch/` is untracked and `.claude/skills` is git-excluded, so the worktree has neither).
- It tells OpenCode to read `KARPATHY` first and follow it, use `TDD` where seams are agreed, and apply the three `GUARDS` and the repo rules: TypeScript strict with no `any`; logical CSS only (`ms-*`, `me-*`, `ps-*`, `pe-*`, never `left`/`right`) so RTL holds; every Arabic string in one `strings.ts`; quantities are integer steps, never floats; merge, unit-step and Arabic-folding logic lives in `shared/` and is imported by both `src/` and `api/`; every API endpoint resolves device, then member, then family and rejects otherwise; never log tokens; use the `GLOSSARY.md` terms in names.
- Tests: Vitest tests sit next to the code as `*.test.ts`; Playwright end-to-end tests live in `e2e/` and run on Chromium only; Dexie tests use `fake-indexeddb`; API tests use a throwaway schema `talabatna_test`, never the live `talabatna` schema; no snapshot tests and no network in unit tests. A node id is `path/to/file.test.ts -t "test name"`. Run `PYTEST` on exact test node ids, never a whole file; if it needs a broader check it stops and reports. No slow new tests, no churn in unrelated ones.
- Run `GATES` on the changed files before reporting done, and include the real output.
- Add the brief lines from `openwolf.md`.
- After it reports, run the Windows hygiene checks (`recovery.md` C).

**Exit:** `Step 1 done: <few words>` (done reported with test and lint output, not yet trusted; hygiene clean)

## 2. Verify

**Goal:** every confirmed defect fixed; you have run the tests yourself.

- **Review.** Three reviewers. Read `reviewer-briefs.md`. Run `/opencode-delegate --lane <rev-1|rev-2|rev-3> --cd <worktree>` in parallel, each with its own `--out-dir`, the same brief, and no sight of the others' findings. Every brief carries the scope block and the review brief verbatim, with `PYTEST` as the test command. Watch each `events.jsonl`. A reviewer that fails gets a spare lane (`config.md`).
- **Triage.** If reviewers disagree, check the claim yourself and record the verdict before sending anything. Send confirmed issues to the implementer, rerun tests and lint, and repeat until clean. Re-dispatch a reviewer only for complex bugs; fix 1-3 simple ones yourself and rerun only tests and lint.
- Run the touched tests yourself and read the output.

**Exit:** `Step 2 done: <reviewers, findings fixed>`

## 3. Fallback (only if needed)

Timeout or degraded output: follow `recovery.md` A and B.

**Exit:** `Step 3 done: <recovered, or restarted on lane X>`

## 4. Guards re-check

- Triage the guard and Karpathy findings from all three reviewers: check each against the code, fix the real ones, record rejected ones with a reason. Do not re-apply the guard checklists yourself.
- After the last fix, run the touched test files once with `PYTEST`, and `GATES` on the changed files. A base check (new test fails on old code) runs only the new tests, once. Full gates run in Step 6.
- Record memory and run `wolf-sync out --dry-run` (`openwolf.md`).

**Exit:** `Step 4 done: <fixed N, rejected M, memory delta or why empty>`

## 5. Land

**Goal:** `BASE` contains the commits; worktree and branch are gone.

- Pre-land check: the `Step 0-4 done` lines all exist; if not, do the missing step.
- Show the user branch names, diff summary and proposed commit message(s); ask before committing, landing or removing anything. (Under lanes, the caller's "Audit passed, do Step 5" is the approval.)
- Commit in the worktree: one logical change per commit, `git add` specific paths, repo lint on staged files, never `--no-verify`. If hooks auto-fix and abort, review, re-stage the same paths, commit again. Read `.claude/skills/commit/SKILL.md` in full and follow it. - Plain imperative subject (`Add list sorting`); no type prefix.
- No Co-Authored-By and no Generated-with lines.
- Run `.claude/skills/commit/secret-scan.sh` before any push. The repo's attribution rules beat any default.
- Rebase, then fast-forward (nothing is checked out in the main checkout). On a rebase conflict, stop, report, keep the worktree.
  ```bash
  git -C "$ROOT/.worktrees/TICKET" rebase BASE
  git -C "$ROOT" fetch . TICKET_BRANCH:BASE
  ```
- Run `wolf-sync out` before removing any worktree and paste its output in the report (`openwolf.md`). Judge its "orchestrator review" lines per `.claude/skills/openwolf-merge/SKILL.md`.
- Before cleanup, stop every process this lane started from inside the worktree (a throwaway Postgres, vitest, a dev server), by the PID you noted when you started it; note each PID at start. Never a broad kill by name, and never stop the OpenCode service while another lane runs.
- Clean up from `$ROOT`, not inside the worktree. Check the ancestor first so an unlanded worktree is never force-deleted. `-D` because `-d` compares against the checked-out branch, not `BASE`:
  ```bash
  cd "$ROOT"
  git merge-base --is-ancestor TICKET_BRANCH BASE || { echo "TICKET_BRANCH not in BASE; keep the worktree"; exit 1; }
  git worktree remove "$ROOT/.worktrees/TICKET"
  [ -d "$ROOT/.worktrees/TICKET" ] && rm -rf "$ROOT/.worktrees/TICKET"
  git worktree prune
  git branch -D TICKET_BRANCH
  ls "$ROOT/.worktrees"; git worktree list
  ```
- If `git worktree remove` refuses because of modified or untracked files, stop and report; do not `rm -rf` past it. Paste the `ls` and `git worktree list` output in the report. Report a leftover directory only if it survives `rm -rf`, and name the holding process if you can find it.
- Do not push or run `gh` in this step; Step 6 pushes and opens the PR.

**Exit:** `Step 5 done: <SHA>`

## When run by `/orchestrate-talabatna`

Do Steps 0-4, then stop and report: each `Step N done` line, `git diff --stat`, the proposed commit message, branch and worktree names, the real `GATES` and test output, and the `wolf-sync out --dry-run` output verbatim (or why the delta is empty). Do not commit, land or clean up until the caller messages you to do Step 5; do Step 6 only on its word. While OpenCode runs, wait for the relay's background-completion notification; if your turn would otherwise end, `Monitor` until `result.json` exists. A `/claude-delegate` child has no Skill, Agent or task tools and cannot commit: read each referenced skill's `SKILL.md` instead of invoking it.

## 6. Final (after the last ticket of its PR group)

**Goal:** whole-branch bug sweep and the repo's full gates.

- Create the worktree `.worktrees/pr_PR_SLUG` at `BASE`'s tip (`git -C "$ROOT" worktree add "$ROOT/.worktrees/pr_PR_SLUG" PR_BRANCH`); the name is per PR so concurrent PRs never share one. `<start>` is `BASE`'s tip before the group's first ticket.
- Run the final review over `<start>..BASE` in `pr_PR_SLUG`: main reviewer, debate, then the main reviewer's final call (`reviewer-briefs.md`, Final review). `SPEC` is `scratch/issue-ISSUE/plan.md`, `TEST_CMD` is `PYTEST`, and `REVIEW_DIR` is `$ROOT/scratch/issue-ISSUE/pr-PR_SLUG/review/`. Fix the agreed findings through OpenCode, check contested ones yourself, rerun the gates. Design questions go in your report to the caller; reviewers never reach the user.
- `git fetch origin`, rebase onto `origin/main` (so the PR sits on the last merged PR), then with `ENV` run the repo's pull-request checklist:
- `pnpm exec tsc --noEmit`
- `pnpm exec eslint .`
- `pnpm exec prettier --check .`
- `pnpm exec vitest run --maxWorkers=4`
- `pnpm exec playwright test --project=chromium` (once `e2e/` exists)
- `pnpm exec drizzle-kit check` (once `api/` has a schema)
- `pnpm exec vite build`
- `bash .claude/skills/commit/secret-scan.sh`
- Grep docs and examples for each changed public symbol or default; list matches or record "no affected docs". Update README when behaviour or setup changes.
- Write `$ROOT/scratch/issue-<ISSUE>/pr-PR_SLUG/pr.md` following `.claude/skills/pr-compose/SKILL.md` (`Closes #ISSUE` only if this PR finishes the issue's last ticket, else `Refs #ISSUE`). Remove `pr_PR_SLUG` once the user confirms, after `wolf-sync out`. Then run `.claude/skills/commit/secret-scan.sh`, push `PR_BRANCH` with `git push -u origin PR_BRANCH`, and open the PR with `gh pr create --body-file scratch/issue-ISSUE/pr-PR_SLUG/pr.md`. Never merge it. Stop: the user reviews and merges.

**Exit:** `Step 6 done: <gates, PR draft path>`
