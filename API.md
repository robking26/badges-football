# Footy Badge API

Licence-free football club crests as **SVG**, served from Vercel serverless
functions. External sites and apps call it to render club badges without
licensing official logos.

- **Base URL:** `https://badges.football` (the `badges-football.vercel.app` deployment URL also works)
- **Versioned path:** `/v1/...` (rewrites to `/api/...`)
- **Format:** SVG (`image/svg+xml`) — scales losslessly to any size
- **CORS:** enabled (`Access-Control-Allow-Origin: *`) so browsers/apps can fetch or `<img>`-embed
- **Clubs:** 2,950 across the covered leagues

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

## Endpoints

### `GET /v1` — API info (no key)
Returns version, club count, auth info and example URLs.

### `GET /v1/badge/{slug}.svg` — a crest
Query: `size` (8–1024, default 128), `key`.
```
GET /v1/badge/arsenal-fc.svg?key=demo&size=64   ->  200 image/svg+xml
```

### `GET /v1/clubs` — search / list
Query: `q` (name contains), `country`, `league`, `limit` (≤500, default 50), `offset`, `key`.
```
GET /v1/clubs?q=celtic&key=demo
{ "total": 3, "count": 3, "limit": 50, "offset": 0,
  "results": [ { "slug": "celtic-fc", "name": "Celtic FC", "country": "Scotland",
    "league": "Scottish Premiership", "colours": {...},
    "svg": "https://.../api/badge/celtic-fc.svg" } ] }
```

### `GET /v1/club/{slug}` — one club's metadata
Returns name, country, league, colours and ready-made SVG URLs at common sizes.

## Examples

**HTML embed**
```html
<img src="https://badges.football/v1/badge/fc-barcelona.svg?key=demo&size=48" alt="Barcelona" width="48" height="48">
```

**curl**
```bash
curl "https://badges.football/v1/badge/inter-milan.svg?size=128" \
  -H "Authorization: Bearer demo" -o inter.svg
```

**fetch (JS)**
```js
const r = await fetch('https://badges.football/v1/clubs?q=rangers', {
  headers: { 'x-api-key': 'demo' }
});
const { results } = await r.json();
```

## Responses & errors
- `200` success · `401` missing/invalid key · `404` unknown slug · `501` PNG (not enabled) · `204` CORS preflight.
- Error bodies are JSON: `{ "error": "...", "message": "..." }`.

## Notes
- **SVG only** for now — it renders crisply at any size on web and native. PNG
  returns `501`; it can be added later with a rasterizer (e.g. `@resvg/resvg-js`).
- **Caching:** badges are sent with long cache headers (`s-maxage` for the CDN),
  so repeat requests are served from Vercel's edge.
- **Rate limiting** is not enforced in this build (would use Vercel KV / Upstash);
  add it before opening the `demo` key to the public.
- Data comes from `clubs-api.json`; regenerate it with
  `python3 scripts/sync-plugin-data.py` when the library changes.
