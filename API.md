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
- **Teams:** 6,900+ in the catalogue across 172 countries (published coverage is curated and grows over time)
- **License:** free for non-commercial use ([PolyForm Noncommercial 1.0.0](LICENSE)); source-available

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

- **Free self-serve keys.** Create a key instantly with `POST /v1/signup` (`{ "email": "you@example.com" }`), or from the website. Keys are free for non-commercial use, each with its own plan, rate limit and metering.
- **Public demo key:** `demo` (works out of the box for testing; heavily rate
  limited). Disable in production with `FBA_DISABLE_DEMO=1`.
- For `<img>` embeds (which can't send headers) use the `?key=` query param.
- Check your own plan and remaining quota any time at
  [`GET /v1/account`](#get-v1account--your-key-plan--usage).

### Plans & rate limits

Plans set default limits; a key can override `rpm`/`daily` individually
(`0` = unlimited).

| Plan | Requests/min | Requests/day |
|---|---|---|
| `demo` (public) | 300 | 10,000 |
| `standard` (free, self-serve) | 3,000 | unlimited |

Every response carries rate-limit headers:

```
X-RateLimit-Limit: 600
X-RateLimit-Remaining: 599
X-RateLimit-Reset: 1755302400        # unix seconds, start of next window
```

When a limit is exceeded the API returns **`429`** with a `Retry-After`
(seconds) header and a JSON body describing the `scope` (`minute` or `day`).

### Managing your key (library + Figma plugin)

Sign in to the **library** and the **Figma plugin** with your
**email + password** to view and manage the free key issued to your account —
the same key used for the API. One account unlocks all three surfaces, and
revoking it cuts off all three.

`POST /v1/login` with `{ email, password }` returns the assigned key:

```
POST /v1/login   { "email": "buyer@acme.com", "password": "…" }
->  { "ok": true, "email": "buyer@acme.com", "key": "bf_live_…", "plan": "standard", "label": "Acme Sportsbook" }
```

Wrong credentials return `401`; too many attempts return `429`.

### Issuing & revoking keys (operators)

- Create a client account (email/password + key): `node scripts/gen-account.js
  --email buyer@acme.com --label "Acme"` — prints the
  credentials and an `FBA_ACCOUNTS_JSON` entry. This also provisions the key.
- API-only key (no login): `node scripts/gen-key.js --label "Acme"` — add to
  `FBA_KEYS_JSON`.
- Revoke by removing the entry or setting `"active": false`.
- Set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` to enforce limits
  and count usage globally across serverless instances (see `.env.example`).

Full setup: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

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

### Two ways to integrate

1. **Match to Badges IDs once (no mapping needed).** Look each team up with
   `GET /v1/clubs?q=<name>`, store its `slug`/`badges_id` alongside your team
   record, then render with `/v1/badge/<slug>.svg`. Fastest to go live.
2. **Use your provider's team IDs (self-service, instant).** Link your
   provider's team list to your account once — from the library's **Connect
   data** panel or `POST /v1/mappings/import` — then call
   `/v1/badge?provider=opta&team_id=<your id>` directly, no matching in your
   product and no redeploy. Full walkthrough:
   [`docs/PROVIDER-ONBOARDING.md`](docs/PROVIDER-ONBOARDING.md).

### `POST /v1/mappings/import` — link a provider's team IDs (self-service)
Body: `{ "provider": "opta", "rows": [ { "id", "name", "country?", "league?" } ] }`
(or `{ "provider", "csv" }`). Maps your IDs to canonical teams, stored against
your account, live immediately. Returns a match report (matched / unmatched /
ambiguous). Add `"preview": true` for a **dry run** — it returns the same report
without saving. Requires the store (Upstash) to be configured.

### `GET /v1/mappings` — your linked providers
Lists the providers you've linked and how many teams each covers.
`DELETE /v1/mappings?provider=opta` unlinks one.

Resolution order for `provider`+`team_id`: your account's mappings first, then
the global (operator-curated) mapping.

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

### `GET /v1/account` — your key, plan & usage
Returns the calling key (masked), its plan, limits and today's usage.
```
GET /v1/account?key=demo
{ "key": "bf_live_…a79b", "label": "Acme Sportsbook", "owner": "acme",
  "plan": "integration", "active": true,
  "limits": { "requests_per_minute": 600, "requests_per_day": 500000 },
  "usage_today": { "used": 42, "remaining": 499958, "resets_at": "…T00:00:00.000Z" },
  "metering_backend": "upstash" }
```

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
- `200` success · `400` bad request / unknown provider · `401` missing/invalid/revoked key · `404` unknown team · `429` rate limit exceeded · `501` PNG (not enabled) · `204` CORS preflight.
- Error bodies are JSON: `{ "error": "...", "message": "..." }`.

## Notes
- **SVG only** for now — it renders crisply at any size on web and native. PNG
  returns `501`; it can be added later with a rasterizer (e.g. `@resvg/resvg-js`).
- **Caching:** badges are sent with long cache headers (`s-maxage` for the CDN),
  so repeat requests are served from Vercel's edge.
- **Rate limiting & usage** are enforced per key. With Upstash Redis configured
  they are global across serverless instances; without it, limiting falls back
  to a best-effort per-instance in-memory counter (fine for low volume / dev).
  Setup: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
- **Contact form** submissions post to `POST /v1/lead` and are emailed via
  Resend when configured (see `docs/DEPLOYMENT.md`); otherwise the page keeps a
  local copy. Not part of the authenticated data API.
- Team data comes from `clubs-api.json`; provider mappings from
  `provider-mappings.json`. Regenerate the team data with
  `python3 scripts/sync-plugin-data.py` when the library changes.
