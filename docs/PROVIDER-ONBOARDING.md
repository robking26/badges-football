# Onboarding: link your data provider to Badges

Badges renders one consistent visual identity for every football team. To make
it resolve **the team IDs your data feed already uses** (Opta, Sportradar, an
in-house feed, anything), you link that provider's team list once. After that,
one API call turns any of your team IDs into a badge — standalone or as the
fallback beneath your licensed artwork.

There are two ways to link, and a zero-setup option that needs no linking at all.

---

## Option A — Instant self-service linking (recommended)

Map your provider's IDs to Badges yourself, live in seconds, no redeploy. Works
from the client portal UI or the API. (Requires the hosted store to be
configured — it is on badges.football.)

### From the portal (no code)

1. Sign in at **badges.football → Client sign in** (your email + password).
2. Click **Connect data** in the header.
3. Enter a **provider name** — `opta`, `sportradar`, or your own label like
   `inhouse`.
4. Paste your **team list as CSV** with a header row (or click **Download
   template** for the format):

   ```csv
   id,name,country,league
   123,Blackburn Rovers,England,Championship
   456,Arsenal FC,England,Premier League
   ```
   `id` and `name` are required; `country` and `league` are optional but improve
   matching.
5. Click **Preview matches** to see how many teams match and which rows are
   unmatched/ambiguous — nothing is saved yet. Refine your CSV if needed, then
   click **Save mapping**. It's live immediately.

### From the API

```bash
curl -X POST "https://badges.football/v1/mappings/import" \
  -H "x-api-key: YOUR_KEY" -H "Content-Type: application/json" \
  -d '{
        "provider": "opta",
        "rows": [
          { "id": "123", "name": "Blackburn Rovers", "country": "England", "league": "Championship" },
          { "id": "456", "name": "Arsenal FC" }
        ]
      }'
# { "matched": 2, "stored": 2, "unmatched_count": 0,
#   "example": "/v1/badge?provider=opta&team_id=123" }
```

You can also send `{"provider":"opta","csv":"id,name,country,league\n..."}`.

Manage what you've linked:

```bash
curl "https://badges.football/v1/mappings"            -H "x-api-key: YOUR_KEY"   # list providers + counts
curl -X DELETE "https://badges.football/v1/mappings?provider=opta" -H "x-api-key: YOUR_KEY"  # unlink
```

Your mappings are scoped to your account — no other client sees or affects them.

---

## Use it

Once linked, resolve any of your provider's team IDs:

```bash
# the badge image, by your provider's team ID
GET https://badges.football/v1/badge?provider=opta&team_id=123&key=YOUR_KEY   -> SVG

# the canonical record (id, colours, asset URLs)
GET https://badges.football/v1/teams/resolve?provider=opta&team_id=123&key=YOUR_KEY

# resolve many at once
GET https://badges.football/v1/teams/resolve?provider=opta&team_ids=123,456,789&key=YOUR_KEY
```

**Fallback pattern** — use your licensed asset where you have one, Badges
everywhere else, so users never see an empty crest:

```js
const asset = licensedAssets[team.id]
  ?? `https://badges.football/v1/badge?provider=opta&team_id=${team.id}&key=YOUR_KEY`;
```

---

## Option B — Operator-curated global mapping

For a provider you want mapped for everyone (not per-account), an operator can
import it into the shipped mapping and redeploy:

```bash
node scripts/import-provider-map.js --provider opta --csv teams.csv          # preview
node scripts/import-provider-map.js --provider opta --csv teams.csv --write  # apply, then commit + redeploy
```

Resolution checks a caller's own account mappings first, then this global
mapping — so Option A always overrides Option B for that client.

---

## Option C — No linking (match once to Badges IDs)

If you'd rather not link a provider, match each team once to a Badges `slug` /
`badges_id` and store it in your own data:

```bash
GET https://badges.football/v1/clubs?q=blackburn&key=YOUR_KEY
# -> { "results": [ { "badges_id": "blackburn-rovers", "slug": "blackburn-rovers", ... } ] }

GET https://badges.football/v1/badge/blackburn-rovers.svg?key=YOUR_KEY
```

---

## Matching notes

- Matching is by team name, tolerant of common suffixes (FC, AFC, CF, …).
  `country` and `league` columns disambiguate teams that share a name.
- Unmatched and ambiguous rows are reported back — fix the name or add
  country/league and re-import (re-importing merges, it doesn't wipe).
- Provider IDs come only from your own feed; Badges never fabricates them.
