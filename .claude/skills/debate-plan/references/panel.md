# Panel and brief

## Panel (parallel, one persona per slot)
Lanes own the models (`~/.config/delegate-skills/config.json`); the persona text is `~/.claude/skills/orchestrate-opencode/references/plan-panel-roles.md`.

| Slot | Lane | Persona | Why this model |
|---|---|---|---|
| 1 | `panel-codebase` | codebase-details | deepest, concrete failure cases |
| 2 | `panel-critic` | design-critic | failure scenarios, docs angles (no `--variant high`) |
| 3 | `panel-zoom-out` | zoom-out | fast, cheap, unique finds; needs "allow paid endpoints that train on request data" |
| 4 | `panel-readiness` | implementation-readiness | lightest; reads the plan more than the code |

Each slot's brief is the shared brief below with that persona block appended last (`brief-<slot>.txt`). Model-to-role pairing is a starting guess: re-pair by accepted findings per role in `stats.md` after 3-4 issues.

## Fallbacks (in order, keep the failed slot's persona and brief)
1. `panel-spare-1`
2. `panel-spare-2`

After all tickets have landed, the whole branch gets the final review (Step 6, lanes `review-main` and `review-debate`); that is separate from this panel.

Every panel run passes `--variant high`, except `panel-critic` (that model has none).

## Brief template
Fill every `<...>`. The two lists are the point of the brief: a reviewer given only "likely files" skims and returns in under a minute. Build them from the code you traced while writing the plan.
- **Mandatory reading**: 6-12 entries, each a file plus the functions to read whole (callers and callees of the change, sibling implementations to reuse, existing tests to copy, the docs page).
- **Must-answer questions**: 6-10, each about a risky path you saw: the additive quantity merge and server-order last-write-wins in `shared/` and `api/`; offline outbox replay (idempotent by `op_id`); Arabic search folding; integer-step quantity and unit maths; Family link and device-token auth and revocation; push subscription pruning and the flush batching; the service-worker update flow; the swipe direction mapping under RTL; migrations on the live Render database (only the `talabatna` schema), existing helpers that could be reused, plus the plan's open questions.

```
You are an independent, READ-ONLY reviewer. Do not edit any file. Take your time: a thorough review takes many minutes and dozens of file reads. A shallow skim is a failed review.

Code: <code root>. Plan: <path to plan.md> (read it fully first, incl. "Open questions" and "Draft tickets").
Context: <2-3 sentences: the issue, what the plan changes, maintainer constraints>.

## Mandatory reading (open every one; read the whole function, not grep hits)
1. <file> — <functions / what to determine there>
2. ...

## Questions you MUST answer, each with file:line evidence
A. <question about a risky path>
B. ...
<last>. The plan's open questions: a concrete recommendation for each.

## Output
- Rank findings: critical / major / minor. Each: file:line, what breaks, a concrete failure scenario (inputs -> wrong outcome).
- Tag evidence: [ran] executed code/tests, [read] cited real code you opened, [claim] unchecked. Prefer [read]; minimise [claim].
- You may run read-only commands (python -c, pytest on existing tests, fetching upstream source) to confirm behavior.
- Answers to the questions as a lettered section.
- Judge the ticket split: standalone, right order, nothing broken between tickets.
- No padding. End with "Changes I would make to the plan".
Markdown, 800-1500 words.
```
