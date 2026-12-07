<!-- TEMPLATE: this example comes from opensanctions. Replace it with a merged PR from this repo that reads well, then delete this banner. -->

# Example

Adapted from opensanctions/opensanctions#6402, a merged pull request. Copy its shape and tone, not its content.

## Title

[bj_parliament] Split married names into birth and married names

## Description

Follow-up to #6400, from a review of the first production run.

Two deputies' names include both a birth name and a married name, joined by "Epouse" or "Eps":

| Source | Emitted names |
|---|---|
| `TIBOUTE Eps SAMA Emilie` | `TIBOUTE Emilie`, `SAMA Emilie` |
| `SALIOU Epouse AREKPA Alidjanatou` | `SALIOU Alidjanatou`, `AREKPA Alidjanatou` |

Each name is now emitted on its own through a `married_names` lookup, so a search on either name matches. Names containing "Eps" or "Epouse" are checked against it with `warn_unmatched=True`. Entity IDs and party are unchanged, because both are built from the raw name.

These are the only two such names in the current list of 109. A new one is emitted unsplit and logs a warning, so it shows up in the run's issues until a lookup entry is added.

## Checks

- Local crawl: 0 issues, 219 entities (986 statements, up from 984).
- Lint passes.
