# 2026/27 population — research datasets

These files are the **auditable research artifacts** from the 2026/27 global
membership population pass (see `docs/POPULATE-2026-27-REPORT.md`). They are the
source data behind the changes applied to `library.html → window.DATA`, plus the
work that could **not** be safely applied and is queued for review.

Membership (which club plays in which league) is sourced from the public-domain
[openfootball](https://github.com/openfootball) project — the only authoritative
football-data source reachable from the build environment (official club sites,
Wikipedia and Wikidata are blocked by the network egress proxy). **openfootball
carries no colour data**, and no worldwide public-domain club-colour dataset is
reachable, so colours were never fabricated — every unresolved colour is queued,
not guessed.

| File | What it is |
|---|---|
| `openfootball-rosters-2026-27.json` | Authoritative participant lists parsed from openfootball (94 leagues, latest available season per league, cups excluded). One record per league: `{country, league, season, source, teams[]}`. |
| `refiled-2026-27.json` | Existing clubs that were **re-filed** into their real 2026/27 league/country (they were parked in "Other / Non-League" / "Unclassified"). Exact-slug matches only. **Applied** to the dataset. Each: `{id, name, from, to, ofName, season, source}`. |
| `colour-provenance-2026-27.json` | Audit log for every dataset mutation: `{action, id, team, league, country, membershipSource, season, matchTier, verifiedAt, confidence}`. |
| `membership-corrections-2026-27.json` | Matched clubs already in a real league whose league **differs** from openfootball (promotions/relegations/label changes/cross-country). **Report only — not auto-applied**; needs human review. |
| `review-queue-2026-27.json` | Clubs in the 2026/27 rosters that are **not yet in the DB**. Membership is known; **colours are required** before they can render a badge. `tier` = `top`/`lower`. Nothing here was added to production (no verifiable colour source). |
| `duplicates-blocked-2026-27.json` | Re-files that were **skipped** because applying them would have collided with an existing same-name+country record (likely a pre-existing duplicate to merge manually). |
| `ambiguous-2026-27.json` | Rows the matcher could not resolve to a single club (multiple candidates). |
| `added-clubs-2026-27.json` | The 590 new clubs added to the dataset with model-supplied colours (`{i,name,country,league,p,s2,t3,confidence}`). |
| `queue-dup-skipped-2026-27.json` | Queued clubs NOT added because they duplicate an existing club (formal-name/variant), with what they matched. |
| `queue-reserves-skipped-2026-27.json` | Queued reserve/youth sides ("… II", "… B", Jong …) intentionally not added. |
| `corrections-applied-2026-27.json` / `corrections-skipped-2026-27.json` | The 182 applied membership corrections / 4 blocked false matches. |
| `duplicates-merged-2026-27.json` | The 8 duplicate pairs merged (base-slug record kept). |
| `needs-disambiguation-2026-27.json` | San Marino national-team vs club name clash — needs a manual rename decision. |
| `colour-reconciliation-2026-27.json` | Second-pass reconciliation of the low-confidence colours: `corroborated` (agreed → medium), `corrected` (pass-2 override), `stillLow` (both candidate colours recorded for manual verification). |
| `colour-websourced-2026-27.json` | 119 clubs whose colours were sourced via WebSearch, each with the source URL and confidence (`sourceType: web_search` in the provenance log). |
| `colour-still-unresolved-2026-27.json` | The 52 clubs still low-confidence (search budget exhausted / no reliable source) — keep an interpreted colour, need verification. |

**Colour provenance note:** colours for the added clubs are `sourceType: model_knowledge`
— interpreted club-identity colours (home kit / crest), not official brand HEX — each
carrying a `confidence` of high/medium/low. Low-confidence entries (obscure lower-tier /
small-nation clubs) are flagged `cf: "heuristic"` in the dataset and should be verified
against official sources when access allows.

## Reproducing / re-running

The pipeline lives in the session scratchpad (parser + merge). The two committed,
repo-resident tools are:

- `scripts/integrity-check.js` — validates the dataset (hex validity, missing
  primaries, duplicate names/leagues, provider-mapping orphans, and — with a
  snapshot argument — that no existing id or colour was changed).

The merge is **idempotent**: re-running it makes no further changes, because the
re-filed clubs are no longer parked and so no longer match the re-file condition.

## Promoting a queued club

To turn a `review-queue` entry into a live club it needs 2–3 verified HEX colours.
Supply them via the admin "Connect data" CSV upload, or add the club to
`window.DATA` with real colours and re-run `scripts/sync-plugin-data.py`.
