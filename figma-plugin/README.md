# Footy Badge Kit — Figma plugin

A credential-gated Figma plugin for the Footy Badge library. It lets you
**search 2,950 clubs and drop their crest onto the canvas**, and **build a
component set** whose variants can be switched from the right-hand
properties panel (the basis for a publishable Team Library).

## Credentials

| | |
|---|---|
| **Username** | `Admin` |
| **Password** | `badgekitsf00ty` |

Login persists per machine (stored via Figma `clientStorage`) until you hit
**Sign out**. The password is checked against a SHA-256 hash, so the literal
password isn't stored in the source — but note this is convenience gating,
not real security (a determined user can read the plugin code). For true
access control the badges would need to come from an authenticated API.

## Install (development)

1. In Figma desktop: **Menu → Plugins → Development → Import plugin from
   manifest…**
2. Select `figma-plugin/manifest.json` from this repo.
3. Run it from **Plugins → Development → Footy Badge Kit**.

No build step and no network access — the club data is bundled in `ui.html`.

## Using it

**Import size**
- A **Size** selector (**16 / 20 / 24 / 32 px**, default 24) sits under the
  tabs and applies to everything you insert — both single adds and the
  components in a built set.

**Search & add**
- Type a club name, click a result — its crest is added to the canvas at the
  chosen size, centred in the viewport and selected.
- Tick **“Add as a component”** to insert it as a reusable component
  instead of a plain frame.

**Component set (the library)**
- Open the **Component set** tab, pick a **Country** and **Division**, then:
  - **Build this division** — one component set for that division, or
  - **Build all divisions in this country** — every division for the country
    in one go, each as its own component set stacked down the page.
- Each set is built at **all four sizes (16/20/24/32 px)**, giving two variant
  properties: **`Team`** and **`Size`**. Select any instance and you get
  **`Team` and `Size` dropdowns in the right-hand panel** to switch club and
  size. (You can also use Figma's instance-swap on the individual components.)
- Because every club is built × 4 sizes, sets are 4× the club count
  (e.g. a 24-club division = 96 variants) — large countries can take a moment.

**Live vs bundled data**
- On login the plugin fetches the latest dataset from
  `https://badges-football.vercel.app/clubs-api.json`. A status line under the
  tabs shows **“Live data · N clubs”** when it succeeds.
- If the fetch is blocked/offline it silently falls back to the dataset
  **bundled in `ui.html`**, shown as **“Bundled data · N clubs”**, so the
  plugin always works. Change `API_URL` in `ui.html` if you host the JSON
  elsewhere.

### Publishing as a Team Library
1. Build the component set(s) you want in a Figma file.
2. **Assets panel → Libraries → Publish** (requires a Figma
   Organization/Team plan).
3. Other files can then enable the library and pull in / switch badges from
   the Assets panel and the right-hand panel.

> A published `.fig` library file can't be generated outside the Figma app,
> so this plugin is the tool that *creates* the components inside Figma — run
> **Build component set**, then publish the file.

## Files
- `manifest.json` — plugin manifest
- `code.js` — main thread (creates nodes, components, variant sets; persists auth)
- `ui.html` — plugin UI with the embedded club dataset (login, search, builder)

## Updating the club data
The plugin uses two copies of the dataset: the live `clubs-api.json` (served
by Vercel) and the bundled fallback array inside `ui.html`. Regenerate both
from the master `library.html` in one command:

```bash
cd figma-plugin && npm run sync     # or: python3 scripts/sync-plugin-data.py
```

Then commit `clubs-api.json` and `figma-plugin/ui.html`. The live copy is
picked up automatically on next login (no re-install); the bundled copy keeps
the plugin working offline.
