/* POST /api/signup  (also /v1/signup)
   Self-serve free API key. Anyone can create a key instantly — no sales step.
   Body: { email, label?, company_website? (honeypot) }
   -> { ok, email, key, plan }
   Persists via the same account store the admin manages (Upstash). Public, so
   protected by a honeypot field and per-IP rate limiting. Same shape as lead.js. */
const accounts = require('../accounts');
const store = require('../store');
const ratelimit = require('../ratelimit');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function readBody(req) {
  return new Promise(resolve => {
    if (req.body != null) {
      if (typeof req.body === 'string') { try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); } }
      return resolve(req.body);
    }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 20000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 200);
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' }); return; }

  // throttle per IP — key creation is cheap but we don't want abuse
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  try {
    const rl = await ratelimit.consume({ owner: 'signup:' + ip, rpm: 3, daily: 20 });
    if (!rl.ok) { res.setHeader('Retry-After', String(rl.retryAfter || 60)); res.status(429).json({ error: 'rate_limited', message: 'Too many sign-ups from this address. Try again shortly.' }); return; }
  } catch (e) { /* fail open */ }

  const body = await readBody(req);
  if (clean(body.company_website)) { res.status(200).json({ ok: true }); return; } // honeypot: pretend success

  const email = clean(body.email, 160).toLowerCase();
  if (!validEmail(email)) { res.status(400).json({ error: 'invalid_email', message: 'Enter a valid email address.' }); return; }

  if (!store.enabled()) {
    res.status(503).json({ error: 'signup_unavailable', message: 'Self-serve keys are temporarily unavailable. Use the public demo key (key=demo) meanwhile.' });
    return;
  }

  try {
    const built = await accounts.createAsync({ email, label: clean(body.label, 120) || email, plan: 'standard' });
    res.status(201).json({ ok: true, email, key: built.rec.key, plan: built.rec.plan });
  } catch (e) {
    const msg = String(e && e.message);
    if (msg === 'email_exists' || msg === 'email_exists_env') {
      res.status(409).json({ error: 'email_exists', message: 'An account with this email already exists. Sign in to view your key.' });
    } else if (msg === 'store_unavailable') {
      res.status(503).json({ error: 'signup_unavailable', message: 'Self-serve keys are temporarily unavailable. Use the public demo key (key=demo) meanwhile.' });
    } else {
      res.status(500).json({ error: 'signup_failed', message: 'Could not create a key. Try again.' });
    }
  }
};
