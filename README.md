# badges.football

An open API that returns one consistent, independently-designed crest for
thousands of football teams — by slug, by Badges ID, or by the team ID your
data provider already uses — as SVG or PNG.

**Free for non-commercial use.** Source-available under the
[PolyForm Noncommercial 1.0.0](LICENSE) license. For commercial use, get in
touch first.

- Live site: https://badges.football
- Docs: https://badges.football/integrate.html
- Live demo: https://badges.football/demo.html

Each crest is a single SVG shield recoloured per club from a four-colour
dataset (primary, secondary, tertiary, plus one computed contrast colour), so a
whole league table shares one visual system instead of a patchwork of official
artwork. Use it on its own, or as the fallback beneath licensed assets where you
have no official artwork.

## Quickstart

1. **Get a key.** Create a free key at
   [badges.football](https://badges.football) (self-serve, instant), or test
   anything first with the public `key=demo`.
2. **Request a badge.**
   ```
   GET https://badges.football/v1/badge/liverpool-fc.svg?key=demo
   ```
   Pass the key as `?key=…` or the `x-api-key` header.
3. **Render it.**
   ```html
   <img src="https://badges.football/v1/badge/liverpool-fc.svg?key=demo"
        width="48" height="48" alt="Liverpool FC">
   ```

## API

Base URL `https://badges.football/v1`. All endpoints require a key except the
API index. See [API.md](API.md) for the full reference.

| Endpoint | Purpose |
| --- | --- |
| `GET /v1/badge/{slug}.svg` · `.png` | Crest for a team by slug |
| `GET /v1/badge?provider={p}&team_id={id}` | Crest by a provider's team ID |
| `GET /v1/club/{slug}` | Canonical team record + colours (JSON) |
| `GET /v1/clubs` | List / search the catalogue |
| `GET /v1/teams/resolve` | Resolve a provider ID to a team |
| `GET /v1/coverage` | Catalogue coverage summary |
| `GET /v1/account` | Your key's plan, limits and usage |
| `POST /v1/signup` | Create a free key (`{ email }`) |

### Keys

Keys are free and self-serve. `POST /v1/signup` with `{ "email": "you@…" }`
returns a key immediately; manage it by signing in at `/library.html`. The
public `demo` key is rate-limited and meant for trying the API, not production.

## Dataset

The catalogue is ~6,900 teams across 172 countries and 340+ leagues. Which teams
are callable by the public API is curated via a publish flag; coverage grows
over time. The public, published slice is served from `clubs-api.json`; the full
master is managed through the admin Library Manager (`/admin.html`).

Each public record is slimmed to `{ s, c, lg, sf, ss, sh, bs }` — name, country,
league and the four rendered colours. `scripts/sync-plugin-data.py` regenerates
the published artifacts from the master.

## Running it

A static site plus serverless functions, deployed on Vercel. The whole API lives
in one function (`api/main.js`) routed by `vercel.json`. Self-serve keys and
accounts persist to Upstash Redis when `UPSTASH_REDIS_REST_URL` /
`_TOKEN` are set; without a store the demo key still works. See `.env.example`
for configuration.

## License

[PolyForm Noncommercial 1.0.0](LICENSE) — free for any non-commercial purpose
(personal, academic, charitable, evaluation). Read and modify the source. For
commercial use, contact the maintainers first.

The website design follows the [unslop](https://github.com/heydamir/unslop)
method by Damir Sokolovsky (CC BY 4.0).

## Not affiliated

badges.football provides independently created visual identifiers using its own
design system, not reproductions of official club crests. It is not affiliated
with, endorsed by, or licensed from any club, league, governing body or data
provider; team and provider names are used for identification only.
