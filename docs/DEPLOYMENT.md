# Deployment & integrations

Everything the badges.football API needs is configured through Vercel
environment variables — there is no database to run. This covers the two
optional integrations:

1. **Upstash Redis** — makes API rate limits and usage counts global across
   serverless instances.
2. **Resend** — emails contact-form submissions to your inbox.

Set variables in **Vercel → your project → Settings → Environment Variables**
(add them to *Production*, and *Preview* if you want them on preview
deployments). Redeploy after changing them. See `.env.example` for the full list.

---

## 1. Upstash Redis (rate limiting & usage)

Without Upstash, limiting falls back to a best-effort **per-instance in-memory**
counter: correct for one warm instance, approximate once Vercel scales out.
With Upstash, every instance shares the same counters, so a key's limit and
daily usage are enforced globally.

### Steps

1. Create a free account at <https://upstash.com> and click **Create Database**.
   - Type: **Redis**. Pick a region close to your Vercel deployment region.
   - Eviction can stay off. The free tier is plenty for metering.
2. Open the database → **REST API** section. Copy:
   - `UPSTASH_REDIS_REST_URL` (looks like `https://xxxx.upstash.io`)
   - `UPSTASH_REDIS_REST_TOKEN`
3. Add both as environment variables in Vercel and **redeploy**.

> Shortcut: the **Vercel → Integrations → Upstash** integration creates the
> database and injects these two variables for you automatically.

### Verify

```bash
curl "https://badges.football/v1/account?key=demo"
# "metering_backend" should now read "upstash" (was "memory")
```

Make a few requests and watch `X-RateLimit-Remaining` decrement, and
`usage_today.used` climb via `/v1/account`.

### What gets stored

- `rl:min:{owner}:{minute}` — per-minute counter (TTL 60s)
- `rl:day:{owner}:{yyyymmdd}` — per-day counter / usage meter (TTL ~25h)

Keys expire automatically; nothing needs cleaning up. If Upstash is ever
unreachable, the limiter **fails open** (requests are allowed) so the API stays
up.

---

## 2. Resend (contact-form → your inbox)

The landing page posts contact submissions to `POST /v1/lead`, which emails
them to you. Until this is configured, the form still works — submissions are
kept in the visitor's browser `localStorage` — but nothing is emailed.

### Steps

1. Create an account at <https://resend.com>.
2. **Add & verify your domain** (`badges.football`) under **Domains** — follow
   their DNS records (SPF/DKIM). You can only send *from* a verified domain.
3. Create an **API key** under **API Keys**.
4. Add these environment variables in Vercel and **redeploy**:
   - `RESEND_API_KEY` — the key from step 3
   - `LEAD_FROM_EMAIL` — a sender on the verified domain, e.g. `leads@badges.football`
   - `LEAD_TO_EMAIL` — where you want enquiries delivered (any inbox)

### Verify

```bash
curl -X POST "https://badges.football/v1/lead" \
  -H "Content-Type: application/json" \
  -d '{"email":"buyer@example.com","company":"Test Co","use":"trial"}'
# {"ok":true,"delivered":true}   -> check LEAD_TO_EMAIL
```

If you get `"delivered":false`:
- `reason":"email_not_configured"` — one of the three env vars is missing.
- `reason":"send_failed"` — usually the sender domain isn't verified yet, or the
  API key is wrong. Check the function logs in Vercel.

### Notes

- The reply-to is set to the enquirer's email, so you can reply directly.
- A hidden honeypot field and light per-IP rate limiting (5/min, 50/day) guard
  against spam bots.
- No API key is required for `/v1/lead` (it's the public contact form).

---

## 3. Client accounts (library + Figma plugin login)

Clients sign in to the **library** and the **Figma plugin** with an
**email + password**. On success they're handed the **API key** assigned to
their account — the same key powers the API. One credential, all three surfaces.

### Create an account

```bash
node scripts/gen-account.js --email buyer@acme.com --label "Acme Sportsbook"
```

This prints:
- the **login email + password** to give the client (password auto-generated
  unless you pass `--password`),
- their **API key**, and
- a JSON entry to add to the **`FBA_ACCOUNTS_JSON`** env var (a JSON object
  merging all client accounts).

Add the entry in Vercel and redeploy. Because the account carries its own key,
this **also provisions API access** — no separate `FBA_KEYS_JSON` entry needed.

- Passwords are pbkdf2-hashed; only the salt + hash are stored, never plaintext.
- Revoke a client (all three surfaces at once) by removing their entry or
  setting `"active": false`.
- Clients can view/copy their key any time from the **API key** button in the
  library header.

### Admin UI (`/admin.html`)

Instead of the CLI, you can create and manage client accounts from a web UI at
**`https://badges.football/admin.html`**.

1. Set **`FBA_ADMIN_PASSWORD`** in Vercel (and optionally `FBA_ADMIN_SECRET`);
   redeploy. Sign in at `/admin.html` with that password.
2. **Create account** — enter the client's email and company. The UI shows the
   generated password and API key to copy and send to the client (all clients
   are on the single **Standard** plan for now).
3. **Manage** — activate/deactivate (deactivating instantly revokes their key
   across API, library and plugin), reset their password, copy their key, or
   delete the account.
4. **Usage** — the admin's Usage panel shows each client's requests today vs
   their quota, remaining quota, period total, average/day and a 7/14/30-day
   trend sparkline (busiest first). Click **Providers** on a row for a
   per-provider breakdown (requests over the window + teams linked). Accurate
   history needs Upstash; on the in-memory fallback it reflects only the current
   instance.
5. **Export CSV** — the Usage panel's *Export CSV* button downloads the current
   window as a spreadsheet (per client: plan, quota, today, remaining, period
   total, avg/day, and one column per day) for billing or reporting.
6. **Quota alerts** — when Resend is configured (section 2) and a client's plan
   has a finite daily quota, Badges emails **ALERT_TO_EMAIL** (or
   `LEAD_TO_EMAIL`) the first time they cross `FBA_ALERT_PERCENT` (default 80%)
   and again at 100% of their daily limit — once each per day. Needs Upstash for
   the dedupe guard and accurate counts.

Live create/edit/delete **requires the Upstash store** (section 1) so accounts
persist and take effect immediately. Without Upstash, the admin UI still works
but "Create account" just returns an `FBA_ACCOUNTS_JSON` entry for you to paste
and redeploy (same as the CLI). The admin page is `noindex` and gated by the
admin password; keep that password strong.

### Keys without a login (server-to-server only)

If a customer only needs the API (no library/plugin login), mint a bare key
instead and add it to `FBA_KEYS_JSON`:

```bash
node scripts/gen-key.js --label "Acme" --owner acme
```

Full API details in [`API.md`](../API.md).

---

## 4. Onboarding a client's provider IDs (Opta, Sportradar, …)

To let a client call `/v1/badge?provider=opta&team_id=<their id>`, badges.football
must hold the mapping from their provider's team IDs to canonical teams. Those
IDs are the client's own licensed data — we never fabricate them.

**Preferred: self-service, instant.** With Upstash configured, clients link
their own provider from the library's **Connect data** panel or
`POST /v1/mappings/import` — mapped to their account, live with no redeploy.
Full flow: [`docs/PROVIDER-ONBOARDING.md`](PROVIDER-ONBOARDING.md). The operator
CSV flow below remains for global, all-clients mappings.

1. Ask the client to export a CSV from their feed with a header row and columns
   for the provider **id** and team **name** (optionally **country** and
   **league**, which improve matching):

   ```csv
   opta_id,team_name,country,league
   1001,Blackburn Rovers,England,Championship
   1002,Arsenal FC,England,Premier League
   ```

2. Dry-run the importer to see what matches:

   ```bash
   node scripts/import-provider-map.js --provider opta --csv acme-opta.csv
   ```

   It reports matched / ambiguous / unmatched rows. Add country/league columns
   to resolve ambiguities; hand-check any unmatched teams.

3. Apply and redeploy:

   ```bash
   node scripts/import-provider-map.js --provider opta --csv acme-opta.csv --write
   ```

   This merges the mapping into `provider-mappings.json` and registers the
   provider. Commit the change and redeploy to publish it.

Clients who'd rather not map by provider ID can instead match once to Badges
`slug`/`badges_id` values via `/v1/clubs?q=…` — no import needed. See
[`API.md`](../API.md) for both integration paths.
