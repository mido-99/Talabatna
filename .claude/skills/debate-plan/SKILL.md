---
name: debate-plan
description: Plan a talabatna issue by having a panel of OpenCode models critique the plan and its ticket draft independently, then fold their findings into the plan and write the final tickets. Takes an issue number or an existing plan path. Use whenever the user says "debate plan", "debate the plan", "have the models review the plan/tickets", "plan issue N with the panel", or wants an issue planned before orchestrating it, even if they do not name the skill.
---

# Debate plan (talabatna)

You plan and judge; the panel only critiques. One round: draft, independent critique, revise, tickets that `/orchestrate-talabatna` can run.

`ROOT=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")`, `DIR=$ROOT/scratch/issue-<ISSUE>`. Never merge a PR; ask the user first before posting a comment or reply on GitHub.

## 1. Plan
Use the given plan path or an existing `$DIR/plan.md` as is. Otherwise read the issue with its comments and run `/make-plan` (or the repo's planning skill), writing to `$DIR/plan.md`. Append `## Draft tickets` (title, what it delivers, blocked-by; vertical slices, no files yet).

## 2. Brief
Fill the template in `references/panel.md` into `$DIR/debate/brief.txt`, including its Mandatory reading and Must-answer questions lists; a brief without them gets skims. Then write one `$DIR/debate/brief-<slot>.txt` per slot: the shared brief plus that slot's persona block from `~/.claude/skills/orchestrate-opencode/references/plan-panel-roles.md` appended last. Slots: `codebase`, `critic`, `zoom-out`, `readiness`. Code root: main checkout after `git fetch origin`, or the PR worktree under `$ROOT/.worktrees/` when following up an open PR.

## 3. Dispatch
Before dispatching, `node "$HOME/.agents/skills/delegate-setup/scripts/config.mjs" load` must list the four `panel-*` lanes and two spares; if one is missing, tell the user. Use `/opencode-delegate`: one `relay.mjs` per slot, each its own background Bash call (no `nohup`/`&`), all in one turn:

`node <opencode-delegate>/scripts/relay.mjs --brief $DIR/debate/brief-<slot>.txt --lane panel-<slot> --cd <code root> --variant high --idle-timeout 10m --out-dir $DIR/debate/<slot>`

Drop `--variant high` for `panel-critic`. The lane sets the model and read-only. Do not poll; completions and failures arrive as notifications.

## 4. Failures
A fallback re-runs the same `brief-<slot>.txt` with `--lane panel-spare-1`, then `panel-spare-2`: the slot keeps its persona.
- Shallow (finished in under ~2 minutes, under ~30 tool events in `events.jsonl`, or the must-answer questions left unanswered): a failed slot. Re-run it once on the same lane into a fresh `--out-dir`, keeping the first as `<slot>-shallow`; if it is shallow again, use the next fallback.
- Casual (idle timeout, dropped connection, empty reply): wait about a minute, then send one `continue` with `--session <sessionId from result.json>` (not `--resume-last`, which may hit another model).
- Variant rejected by the model: re-run that slot once without `--variant`.
- Failed again, rate limit, or `provider.no-route`: re-run the slot on the next fallback.
- Privacy-setting error ("trains on request data"): tell the user; only they can change it.
- After the run, `git status` in the code root must be clean. A reviewer that wrote a file is a failed slot: revert the file and tell the user which lane did it.

## 5. Synthesise and update
Read each `final.txt` only (not `events.jsonl`). Reviewers never see each other's output. List consensus first (the same finding from two or more personas), then unique findings, with evidence tag and persona. A finding outside its persona's remit is noise: check it, do not count it as consensus. Judge severity yourself; spot-check against the code anything that would change the design, and treat a `[claim]` as unproven until checked. Fold accepted findings into `$DIR/plan.md` and revise the draft tickets. No second round.

## 6. Tickets and report
Run `/mattpocock-skills:to-tickets` and write directly, no quiz. Ask only for a truly user-dependent decision, a GitHub reply/comment, or an irreversible push. Write to `$DIR/issues/NN-<slug>.md`, or `$DIR/<round-slug>/issues/` if tickets already exist there; never overwrite. Then add or replace this issue's line in the `## 🎫 Tickets ready` block of `$ROOT/.wolf/STATUS.md` (create the block below `## 🚀 Next phase` if missing; it is maintained by this skill and `/orchestrate-talabatna`, not by `/handoff`): `- issue: N | folder: <issues folder> | prs: 01→feat/N-a; 02+03→feat/N-b | state: ready (01, 02, …)`. Group the tickets into PRs first: a ticket with no blocker and no dependant gets its own PR; a blocking chain shares one PR (never stacked PRs). Each group names its branch.

Append one line per slot to `stats.md` in this skill's folder (`date | issue | role | model | seconds | cost | findings | accepted | status`, from `result.json`; `accepted` is how many findings you folded into the plan); never read it during a run. Reply with only: a short table (role, model, time, cost, findings, accepted, status), the 3-5 changes the debate forced into the plan, and the ticket paths, ending with the next command: `/orchestrate-talabatna`.
