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

**Search & add**
- Type a club name, click a result — its crest is added to the canvas,
  centred in the viewport and selected.
- Tick **“Add as a component”** to insert it as a reusable component
  instead of a plain frame.

**Component set (the library)**
- Open the **Component set** tab, pick a division (e.g. *England — Premier
  League*), and click **Build component set**.
- The plugin creates one component per club and combines them into a single
  **component set** with a **`Team`** variant property.
- Select any instance of that set and you get a **`Team` dropdown in the
  right-hand panel** to switch between clubs. (You can also use Figma's
  instance-swap on the individual components.)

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
The dataset is inlined into `ui.html` (the `const CLUBS = [...]` array). To
refresh it from the master library, re-extract the slim records
(`s, c, lg, sf, ss, sh, bs`) from `library.html`'s `window.DATA` and replace
that array.
