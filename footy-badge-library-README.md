# Footy Badge Library — handoff notes

This document exists so a fresh Claude Code session (on a different
Anthropic account, with no memory of this conversation) can pick up
exactly where this one left off. It covers what the project is, how
the pieces fit together, what's already been decided and why, and
what's still rough or unfinished.

If you're a Claude picking this up cold: **read this whole file before
changing anything**. Several parts of this codebase look like they
could be simplified or "fixed" but are deliberately shaped the way
they are — the gotchas section below exists because a couple of those
mistakes already got made once.

---

## 1. What this is

A browsable, searchable asset library of football club badges —
2,745 clubs — styled like Google's Material Symbols/Icons library.
Each badge is a single SVG shield shape, recoloured per-club from a
4-colour dataset (primary/secondary/tertiary from the source data,
plus one computed contrast colour). It's a **single self-contained
HTML file** (`dist/index.html`) with everything — CSS, JS, and all
2,745 club records — inlined, so it can be opened directly, emailed,
hosted anywhere, or dropped into claude.ai as an artifact with zero
build step.

The person's stated long-term goal is to eventually expose this as an
**API** (e.g. `GET /badge/{club-slug}.svg`) — nothing has been built
towards that yet, but the recolouring logic is already written as one
small pure function for exactly this reason (see §5).

## 2. Repository layout

```
footy-badge-library/
├── README.md              ← this file
├── Footy_Badges.svg        ← source design asset from the person (authoritative shape reference)
├── data/
│   ├── team_colour_data.json   ← original input: 2,745 clubs, TeamShort/TeamLong/TeamColours only
│   ├── classified.json         ← + Country/League/Confidence added (output of classify.py)
│   └── clubs_full.json         ← final compact dataset the app actually loads (output of colours.py)
├── scripts/
│   ├── classify.py         ← assigns Country + League to every club (heuristics — see §4)
│   ├── colours.py          ← computes the 4 badge-layer colours from primary/secondary/tertiary
│   └── build.py            ← stitches src/* + data/clubs_full.json into dist/index.html
├── src/
│   ├── index_template.html ← HTML shell with __CSS__ / __DATA__ / __APPJS__ placeholders
│   ├── styles.css           ← mobile-first Material Design 3 stylesheet
│   └── app.js               ← all client-side logic (state, rendering, search, export)
└── dist/
    └── index.html           ← BUILD OUTPUT. This is the file the person actually opens/shares.
```

**Never hand-edit `dist/index.html`.** It's generated. Edit
`src/*.py`/`src/*` or `scripts/*`, then rebuild.

### Rebuilding

The pipeline is three independent, idempotent steps, run from the
repo root:

```bash
python3 scripts/classify.py   # data/team_colour_data.json → data/classified.json
python3 scripts/colours.py    # data/classified.json → data/clubs_full.json
python3 scripts/build.py      # src/* + data/clubs_full.json → dist/index.html
```

No dependencies beyond Python 3's standard library and Node (Node is
only used for the test harness below, not the build itself). There is
no `npm install`, no bundler, no transpilation — this is intentionally
zero-toolchain.

There's a rough headless smoke test that was used during development
(not committed here, but trivial to recreate): load `dist/index.html`,
regex out the `window.DATA = [...]` array, `JSON.parse` it, `eval()`
`src/app.js` against a minimal `document`/`window` shim, and confirm
it doesn't throw. No real browser was available in the sandbox this
was built in, so **nothing in here has been visually verified in an
actual browser**. That should be the first thing you do if you have
one available — open `dist/index.html` and actually look at it.

## 3. Data pipeline & classification methodology

The source data (`data/team_colour_data.json`) only has `TeamShort`,
`TeamLong`, and `TeamColours` (1–3 hex codes). It does **not** say
what country or league a club belongs to — the person asked for the
library to be organised by Country → League → Club, so `classify.py`
infers that.

This was explicitly discussed with the person: given 2,745 entries
include national teams, youth/reserve sides, defunct clubs, and
hyper-local amateur teams that don't map to one current league, the
person chose: **bucket anything not confidently identifiable under
"Unclassified" → "Other / Non-League"** rather than guessing wildly or
dropping entries. That decision is baked into `classify.py`'s design —
don't "fix" the unclassified bucket by force-guessing leagues without
re-confirming that's still what's wanted.

`classify.py` assigns each club a **confidence tier**, in this
priority order:

| Tier | Meaning | Current count |
|---|---|---|
| `national` | TeamShort is literally a country name, or TeamLong reads as a football federation/association | 96 |
| `major` | Matched against a curated dict of ~470 well-known senior clubs with their real current league | 474 |
| `heuristic` | Country inferred from naming conventions, language markers, or place-name gazetteers (league defaults to "Other / Non-League") | 1,569 |
| `unclassified` | No confident signal at all | 606 (≈22%) |

The heuristics are a large but ad-hoc pile of regexes and keyword
lists covering: national-team wording patterns, Turkish `-spor`
suffixes, German/Austrian/Swiss club-prefix conventions, Polish
company-suffix conventions, Brazilian "Esporte Clube" phrasing,
Scandinavian spelling differences (`idrottsklubb` vs `idrettslag`),
and a big city→country lookup table for transliterated
Russian/Balkan/Central-European club names. It is **not** a proper
gazetteer or football database — it's pattern-matching against known
naming conventions, built by iterating: classify → sample the
"Unclassified" bucket → spot a pattern → add a rule → re-run. If you
want to improve accuracy, that's the loop to repeat. `classify.py` has
a `Confidence breakdown` print at the bottom — use it to track
progress.

**This is the single most valuable thing to improve next** if the
person comes back wanting higher accuracy. Realistic options, cheapest
to most expensive:
1. Keep mining the `unclassified` bucket for more naming patterns (diminishing returns, already did several passes).
2. Find/license an actual clubs→league database and join on name (fuzzy match on `TeamShort`/`TeamLong`).
3. Hit a football data API (e.g. football-data.org, API-Football) per unmatched club — expensive at 606 lookups but far more accurate than heuristics.

## 4. Gotcha: don't repeat these mistakes

Two real bugs were found and fixed in this project already. Both are
the kind of thing that's easy to reintroduce if the SVG or CSS gets
touched without reading this section.

### 4a. The `spor` substring bug (classify.py)

Turkish clubs conventionally end in `-spor` (Adanaspor, Bursaspor).
The first version of the Turkey heuristic checked `if "spor" in name`
— which also matches inside the English/German word **"sport"**
(`sport`, `Sportverein`, `Sportclub`...), silently misclassifying
hundreds of German amateur clubs as Turkish. Fixed by requiring `spor`
to end a whole word: `re.search(r"spor\b", low)` — `\b` after `r`
correctly rejects "sport" (followed by `t`, not a word boundary) while
still matching "Bursaspor" (followed by nothing/whitespace). **If you
add more suffix-based heuristics, use the same word-boundary trick.**

### 4b. The default-black-fill bug (the SVG template itself)

The badge SVG has three shapes, and **one of them intentionally has no
`fill` attribute** (it's stroke-only — the outer gradient ring). The
*root* `<svg>` element in the source files has `fill="none"`, which
every child inherits unless it overrides it. The first version of the
JS template (`badgeSVG()` in `app.js`) rebuilt the `<svg ...>` opening
tag by hand and **dropped `fill="none"`** — so the stroke-only path
fell back to SVG's spec-default initial fill value, which is **solid
black**, painting over every badge regardless of what colour data said.
Every badge rendered with a black fill "for every single one," which
is exactly how the person caught it.

**The fix:** the root `<svg>` tag in `badgeSVG()` must always include
`fill="none"`, matching the source asset. If you ever regenerate this
function from a new source SVG (see §4c), diff the new file's root
`<svg ...>` attributes against what's in the template — don't just
copy the `<path>` elements.

### 4c. The source SVG has changed shape once already — expect it to again

The person supplied a revised `Footy_Badges.svg` mid-project with
different path geometry AND a different shape→property mapping than
the original (in the old file, fill and stroke for the shield were on
*two separate paths*; in the current file they're both on *one* path).
**`Footy_Badges.svg` in the repo root is the current source of truth.**
If the person supplies another revision, re-derive the shape mapping
from scratch by reading the file directly — don't assume the old
mapping still applies. The three shapes and their current colour
rules (as confirmed with the person) are:

| Shape | SVG role | Colour rule |
|---|---|---|
| **Shield Colour And Stroke** | 1st `<path>`: has both `fill` and `stroke` | `fill` = primary colour, `stroke` = secondary colour |
| **Badge Stroke** | 2nd `<path>`: `stroke` only (gradient), no `fill` | contrast colour — see algorithm below |
| **Shimmer** | 3rd `<path>`: `fill` with fixed `fill-opacity="0.2"` | `fill` = secondary colour (opacity is fixed, never touched) |

Gradient stop offsets/opacities (`0.504635`/`0.5` and `1`/`0.2`) and
direction (`x1/y1/x2/y2`) are **fixed** — only the two `stop-color`
hex values change, and both stops always get the same colour (the
gradient is opacity-only, not a colour blend).

**Badge Stroke contrast algorithm** (implemented in `colours.py`,
`badge_stroke_colour()`), exactly as specified by the person:

```
if tertiary colour exists:
    if tertiary == secondary, or tertiary is (near-)white:
        candidate = primary
    else:
        candidate = tertiary
else:
    candidate = primary

if candidate == primary and primary is (near-)white:
    candidate = secondary
    if secondary is also (near-)white:
        candidate = black
```

"Near-white" is defined as all three RGB channels ≥ 250/255 (some
clubs use off-whites like `#FFFCFC`) — see `is_near_white()` in
`colours.py`.

**123 of the 2,745 clubs only had one colour in the source data** (no
secondary). `colours.py` defaults a missing secondary to white. This
was flagged to the person as an assumption, not silently done.

## 5. Front-end architecture (`src/app.js`)

Single IIFE, no framework, no build step. Rough shape:

- `badgeSVG(club, uid)` — the recolouring function. Takes a club
  record and a unique-per-instance string (for the gradient `id`, so
  multiple badges on one page don't collide), returns an SVG string.
  **This is the function to lift out into an API endpoint later** —
  it's already pure (no DOM access) and only depends on the four
  colour fields on a club record.
- A `tree` object is built once at load from the flat `DATA` array:
  `{ [country]: { total, leagues: { [league]: [clubs...] } } }`,
  with clubs pre-sorted alphabetically (`Intl.Collator` for correct
  accent handling).
- `state` (country/league/query/verifiedOnly/page) drives everything;
  `render()` re-renders sidebar + heading + grid from scratch,
  `renderGrid(false)` appends the next page without touching the rest
  (used by "Load more").
- Pagination is simple slice-based (`PAGE_SIZE = 120`), not virtual
  scrolling — fine for now, would need revisiting if the dataset grows
  much past ~5–10k or if "Load more" gets replaced with infinite
  scroll.
- Export: `downloadSVG`/`downloadPNG` build the SVG string, then for
  PNG draw it onto an offscreen `<canvas>` via an `Image` + object URL
  and `canvas.toBlob`. No server round-trip.
- Confidence tiers (`national`/`major`/`heuristic`/`unclassified`) are
  surfaced in the UI as a coloured dot on every card plus an
  explanatory note in the detail dialog for anything not `national`/
  `major` — this was a deliberate transparency choice given the
  classification accuracy caveats in §3. Don't remove it without
  reconsidering whether the accuracy problem has actually been solved.

## 6. Front-end architecture (`src/styles.css`) — mobile-first

Rewritten mobile-first per the person's request (previously it was
desktop-first with a `max-width: 900px` override block, which is the
wrong direction for "mobile first" even though it produced a similar
visual result). Structure now:

- **Base rules (no media query) target a small phone.** Sidebar is a
  fixed off-canvas drawer (`transform: translateX(-100%)`, opened via
  `.open`), the detail dialog is a bottom sheet
  (`align-items: flex-end` on `.overlay`, rounded top corners only),
  the grid uses a small `--grid-min` card size, touch targets are
  ≥44px, and the search `<input>` is font-size 16px specifically to
  avoid iOS Safari's auto-zoom-on-focus behaviour.
- **`@media (min-width: 600px)`** — large phone/small tablet: more
  breathing room, dialog becomes a centred floating card instead of a
  bottom sheet.
- **`@media (min-width: 900px)`** — tablet/laptop: sidebar flips from
  an overlay drawer to a permanent in-flow rail (`position: static`,
  part of the flex layout), the hamburger button disappears, the
  topbar wordmark subtitle and stats reappear.
- **`@media (min-width: 1280px)`** — desktop: marginal extra spacing
  only, no structural change.

Layout metrics that change per breakpoint (`--topbar-h`,
`--sidebar-w`, `--main-pad-x`, `--grid-min`, `--grid-gap`) are CSS
custom properties reassigned inside each media query, so the
component rules themselves don't need duplicating per breakpoint.

**This has not been visually tested in a real browser** (see §2) —
only reasoned through manually (element widths at 320/375/768/1024px,
grid column counts via the `auto-fill`/`minmax` math, touch target
sizes). If you have a real browser or device available, that's the
highest-value next step: actually look at it at a few widths,
especially the sidebar drawer overlay and the bottom-sheet-to-dialog
transition at 600px.

## 7. Known limitations / open issues

- **606 clubs (~22%) are "Unclassified."** Documented and accepted by
  the person as a deliberate tradeoff (§3), not a bug — but worth
  revisiting if accuracy matters more later.
- **Heuristic classification (1,569 clubs, ~57%) is best-effort, not
  verified.** Spot-checked during development but not exhaustively.
  The confidence-dot UI exists specifically so the person can tell
  which badges to double-check before relying on them.
- **No real-browser visual QA has been done at all** on either the
  original build or the mobile-first rewrite (§2, §6). Sandbox had no
  headless browser and no network access to install one.
- **`dist/index.html` is ~650KB**, almost entirely the embedded
  dataset. Fine for a single artifact/download; would want the data
  served separately (or gzipped) if this becomes a real hosted app.
- **No automated tests.** The only verification harness is the manual
  Node+DOM-shim smoke test described in §2, and it was not preserved
  as a file.
- **No API yet** — see §5, the person's stated future direction.

## 8. Suggested next steps, roughly in priority order

1. **Open `dist/index.html` in an actual browser** (desktop + mobile
   viewport, or a real phone) and fix whatever the mobile-first CSS
   rewrite got wrong in practice — it's untested.
2. Decide whether to invest further in classification accuracy (§3)
   or leave the Unclassified bucket as-is — ask the person.
3. If an API is wanted: extract `badgeSVG()` and the colour-computation
   logic (`colours.py`'s `compute_colours`/`badge_stroke_colour`,
   already pure functions) into a small server (e.g. a serverless
   function keyed by club slug) that serves `image/svg+xml` directly,
   reusing `data/clubs_full.json` as the lookup table.
4. Consider splitting the monolithic single-file build into a real
   multi-file deployment (separate `data.json` fetched at runtime)
   once "single downloadable file" stops being the priority — trades
   portability for a much smaller initial payload.
5. Set up actual version control (`git init`, commit this structure)
   and a real test/screenshot pipeline if continuing in an environment
   with browser access.

## 9. Session history (chronological, condensed)

1. Given `team_colour_data.json` (2,745 clubs, colours only) and an
   original `Footy_Badges.svg`. Asked one clarifying question up front
   about how to handle clubs with no clear current league — person
   chose the "Unclassified" bucket approach (§3).
2. Built the classification pipeline (`classify.py`) iteratively:
   classify → sample unclassified → add rules → repeat, several passes.
   Found and fixed the `spor`/"sport" substring bug (§4a) partway
   through — Turkey's count had ballooned to 454 before the fix, ended
   at a sane 68.
3. Built colour computation (`colours.py`) against the person's
   stated rules for Shimmer / Shield Colour And Stroke / Badge Stroke,
   verified by hand against Arsenal, Hearts, Liverpool, Dortmund, and
   a single-colour edge case (Waterford).
4. Built the Material Design 3 single-file web app (desktop-first at
   this point): sidebar tree, search, paginated grid, detail dialog
   with hex swatches and SVG/PNG export.
5. Person reported the shield fill rendering black for every club, and
   supplied a **revised** `Footy_Badges.svg` with new path geometry and
   the corrected shape→property mapping (fill+stroke combined on one
   path). Root-caused to the missing `fill="none"` on the template's
   `<svg>` root (§4b) — not a data or colour-logic bug. Fixed the
   template to match the new source file exactly.
6. Person asked for mobile-first responsive design plus this handoff
   doc. Rewrote `styles.css` from desktop-first-with-overrides to
   genuinely mobile-first (base = phone, `min-width` queries add
   capability upward). Reorganised the flat working directory into
   this `data/`/`scripts/`/`src/`/`dist/` structure and wrote this file.
