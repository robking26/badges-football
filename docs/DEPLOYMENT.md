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

## 3. Issuing customer API keys (recap)

```bash
node scripts/gen-key.js --label "Acme Sportsbook" --owner acme --plan integration
```

Add the printed entry to the `FBA_KEYS_JSON` environment variable (a JSON
object merging all customer keys), then redeploy. Revoke by removing the entry
or setting `"active": false`. Full details in [`API.md`](../API.md).
