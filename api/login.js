/* POST /api/login  (also /v1/login)
   Client login for the library and the Figma plugin. Validates email +
   password and returns the API key assigned to that account. No API key is
   required to call it. Brute-force throttled per IP and per email.
   Body: { email, password }  ->  { ok, email, key, plan, label } */
const { verifyAsync } = require('../lib/accounts');
const ratelimit = require('../lib/ratelimit');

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
    req.on('data', c => { data += c; if (data.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' }); return; }

  const body = await readBody(req);
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');

  // throttle: per IP and per email
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  try {
    const a = await ratelimit.consume({ owner: 'login:ip:' + ip, rpm: 10, daily: 200 });
    const b = email ? await ratelimit.consume({ owner: 'login:em:' + email, rpm: 5, daily: 50 }) : { ok: true };
    if (!a.ok || !b.ok) {
      const ra = Math.max(a.retryAfter || 0, b.retryAfter || 0) || 60;
      res.setHeader('Retry-After', String(ra));
      res.status(429).json({ error: 'rate_limited', message: 'Too many attempts. Try again shortly.' });
      return;
    }
  } catch (e) { /* fail open */ }

  const acc = await verifyAsync(email, password);
  if (!acc) { res.status(401).json({ error: 'invalid_credentials', message: 'Invalid email or password.' }); return; }

  res.status(200).json({
    ok: true,
    email: acc.email,
    key: acc.key,
    plan: acc.plan || 'coverage',
    label: acc.label || acc.email
  });
};
