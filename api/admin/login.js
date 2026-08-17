/* POST /api/admin/login  (also /v1/admin/login)
   Admin sign-in for the account-management UI. Body: { password } ->
   { ok, token, expires_in }. Throttled per IP. Same-origin only (no CORS). */
const admin = require('../../lib/admin');
const ratelimit = require('../../lib/ratelimit');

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
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' }); return; }
  if (!admin.configured()) { res.status(503).json({ error: 'admin_not_configured', message: 'Set FBA_ADMIN_PASSWORD in the environment to enable admin.' }); return; }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  try {
    const rl = await ratelimit.consume({ owner: 'adminlogin:' + ip, rpm: 8, daily: 100 });
    if (!rl.ok) { res.setHeader('Retry-After', String(rl.retryAfter || 60)); res.status(429).json({ error: 'rate_limited', message: 'Too many attempts.' }); return; }
  } catch (e) { /* fail open */ }

  const body = await readBody(req);
  if (!admin.verifyPassword(body.password)) { res.status(401).json({ error: 'invalid_password', message: 'Incorrect password.' }); return; }

  res.status(200).json({ ok: true, token: admin.issueToken(), expires_in: Math.floor(admin.TTL_MS / 1000) });
};
