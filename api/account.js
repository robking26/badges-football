/* GET /api/account  (also /v1/account)
   Returns the calling key's identity, plan, limits and current usage. Callers
   use this to check their own quota; the key is returned masked. Params: key= */
const { authorize, cors } = require('../lib/badges');
const { maskKey } = require('../lib/keys');
const ratelimit = require('../lib/ratelimit');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  const rec = await authorize(req, res);
  if (!rec) return;

  const u = await ratelimit.usage(rec);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    key: maskKey(rec.key),
    label: rec.label,
    owner: rec.owner,
    plan: rec.plan,
    active: rec.active,
    limits: {
      requests_per_minute: rec.rpm > 0 ? rec.rpm : 'unlimited',
      requests_per_day: rec.daily > 0 ? rec.daily : 'unlimited'
    },
    usage_today: {
      used: u.used,
      remaining: u.remaining < 0 ? 'unlimited' : u.remaining,
      resets_at: new Date(u.reset).toISOString()
    },
    metering_backend: u.backend
  });
};
