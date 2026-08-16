# badges.football API

Independent football team identity as **SVG**, delivered through one
consistent visual system and served from Vercel serverless functions.
External products call it to render a team asset for every team in their
coverage — standalone, or as the fallback beneath their own licensed
artwork. Teams can be resolved by slug, by canonical Badges ID, or by the
team IDs your sports-data provider already uses.

- **Base URL:** `https://badges.football` (the `badges-football.vercel.app` deployment URL also works)
- **Versioned path:** `/v1/...` (rewrites to `/api/...`)
- **Format:** SVG (`image/svg+xml`) — scales losslessly to any size
- **CORS:** enabled (`Access-Control-Allow-Origin: *`) so browsers/apps can fetch or `<img>`-embed
- **Teams:** 2,950 across the covered competitions

> Badges provides independently created visual identifiers using its own
> design system. It is not affiliated with, endorsed by, or licensed from any
> club, league, governing body or data provider. Provider names are used for
> interoperability only, and the example IDs in this document are placeholders.

## Authentication

Every data/image endpoint needs an API key. Pass it any of three ways:

| Method | Example |
|---|---|
| Query param | `...?key=YOUR_KEY` |
| Header | `x-api-key: YOUR_KEY` |
| Bearer | `Authorization: Bearer YOUR_KEY` |

- **Public demo key:** `demo` (works out of the box for testing).
- **Real keys:** set `FBA_API_KEYS` in the Vercel project env (comma-separated).
  Set `FBA_DISABLE_DEMO=1` to turn off the `demo` key in production.
- For `<img>` embeds (which can't send headers) use the `?key=` query param.

## Identity model

Each team has a **canonical record**:

```json
{
  "badges_id": "blackburn-rovers",
  "name": "Blackburn Rovers",
  "slug": "blackburn-rovers",
  "country": "England",
  "league": "Championship",
  "colours": { "primary": "…", "secondary": "…", "shimmer": "…", "stroke": "…" },
  "providers": { "opta": "OPTA-DEMO-BLBR", "sportradar": "SR-DEMO-BLBR" },
  "assets": { "svg": ".../v1/badge/blackburn-rovers.svg", "png": ".../v1/badge/blackburn-rovers.png" }
}
```

- **`badges_id`** — the stable canonical identifier for a team.
- **`slug`** — human-readable identifier (equal to `badges_id` unless names collide).
- **`providers`** — the external sports-data team IDs mapped to this team.

Provider mappings are stored separately from the team record and are
**extensible to any provider with no schema change** — a new provider is just
another key. See `GET /v1/providers` for the currently supported set.

## Endpoints

### `GET /v1` — API info (no key)
Returns version, team count, auth info, the supported providers, and example URLs.

### `GET /v1/badge/{slug|badges_id}.svg` — a team crest
Query: `size` (8–1024, default 128), `key`.
```
GET /v1/badge/blackburn-rovers.svg?key=demo&size=64   ->  200 image/svg+xml
```

### `GET /v1/badge` — a crest by provider ID / Badges ID / slug
Query (one of): `provider` + `team_id`, `badges_id`, or `slug`; plus `size`, `format=svg`, `key`.
```
GET /v1/badge?provider=opta&team_id=OPTA-DEMO-BLBR&key=demo&size=64  ->  200 image/svg+xml
```

### `GET /v1/teams/resolve` — resolve identity to a canonical record (no image)
Resolve a team you already know by provider ID, Badges ID, or slug, and get
back its canonical record (including `providers` and asset URLs).

Single:
```
GET /v1/teams/resolve?provider=opta&team_id=OPTA-DEMO-BLBR&key=demo
GET /v1/teams/resolve?badges_id=blackburn-rovers&key=demo
GET /v1/teams/resolve?slug=blackburn-rovers&key=demo
```

Bulk (provider mapping) — resolves many IDs and reports which didn't match:
```
GET /v1/teams/resolve?provider=opta&team_ids=OPTA-DEMO-BLBR,UNKNOWN&key=demo
{ "provider": "opta", "requested": 2, "matched": 1,
  "unmatched": ["UNKNOWN"], "results": [ { "badges_id": "blackburn-rovers", ... } ] }
```

### `GET /v1/providers` — supported data-provider mappings
Lists the providers Badges can map from, with a non-affiliation note.

### `GET /v1/clubs` — search / list
Query: `q` (name contains), `country`, `league`, `limit` (≤500, default 50), `offset`, `key`.
```
GET /v1/clubs?q=blackburn&key=demo
{ "total": 1, "count": 1, "limit": 50, "offset": 0,
  "results": [ { "badges_id": "blackburn-rovers", "slug": "blackburn-rovers",
    "name": "Blackburn Rovers", "country": "England", "league": "Championship",
    "colours": {...}, "svg": "https://.../v1/badge/blackburn-rovers.svg",
    "providers": { "opta": "OPTA-DEMO-BLBR", "sportradar": "SR-DEMO-BLBR" } } ] }
```

### `GET /v1/club/{slug|badges_id}` — one team's canonical record
Returns the full canonical record: name, country, league, colours, provider
mappings and ready-made SVG URLs at common sizes.

## Fallback pattern

Use your licensed asset where you have one and fall back to Badges everywhere
else — so users always see a team identity instead of an empty placeholder:

```js
// team.id is your sports-data provider's team ID
const asset = licensedAssets[team.id]
  ?? `https://badges.football/v1/badge?provider=opta&team_id=${team.id}&key=API_KEY`;
```

## Examples

**HTML embed**
```html
<img src="https://badges.football/v1/badge/blackburn-rovers.svg?key=demo&size=48" alt="Blackburn Rovers" width="48" height="48">
```

**curl**
```bash
curl "https://badges.football/v1/badge/blackburn-rovers.svg?size=128" \
  -H "Authorization: Bearer demo" -o blackburn.svg
```

**fetch (JS) — resolve then render**
```js
const r = await fetch('https://badges.football/v1/teams/resolve?provider=opta&team_id=OPTA-DEMO-BLBR', {
  headers: { 'x-api-key': 'demo' }
});
const team = await r.json();      // { badges_id, name, assets: { svg }, ... }
img.src = team.assets.svg + '?key=demo&size=48';
```

## Responses & errors
- `200` success · `400` bad request / unknown provider · `401` missing/invalid key · `404` unknown team · `501` PNG (not enabled) · `204` CORS preflight.
- Error bodies are JSON: `{ "error": "...", "message": "..." }`.

## Notes
- **SVG only** for now — it renders crisply at any size on web and native. PNG
  returns `501`; it can be added later with a rasterizer (e.g. `@resvg/resvg-js`).
- **Caching:** badges are sent with long cache headers (`s-maxage` for the CDN),
  so repeat requests are served from Vercel's edge.
- **Rate limiting** is not enforced in this build (would use Vercel KV / Upstash);
  add it before opening the `demo` key to the public.
- Team data comes from `clubs-api.json`; provider mappings from
  `provider-mappings.json`. Regenerate the team data with
  `python3 scripts/sync-plugin-data.py` when the library changes.
