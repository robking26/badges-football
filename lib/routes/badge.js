/* GET /api/badge  (also /v1/badge)
   Resolve a team by data-provider ID, Badges ID, or slug and return its crest.
   Params:
     provider= & team_id=   resolve via a sports-data provider mapping
     badges_id=             resolve by canonical Badges ID
     slug=                  resolve by team slug
     size=8..1024, format=svg|png, key=
*/
const { authorize, cors } = require('../badges');
const { resolveOneAsync, badgeSVG } = require('../providers');
const ratelimit = require('../ratelimit');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;

  const q = req.query || {};
  const r = await resolveOneAsync(q, req.apiKey && req.apiKey.owner);
  if (!r.error && q.provider) { await ratelimit.bumpProvider(req.apiKey && req.apiKey.owner, String(q.provider).toLowerCase()); }
  if (r.error) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(r.error === 'not_found' ? 404 : 400).json({ error: r.error, message: r.message });
    return;
  }

  const format = String(q.format || 'svg').toLowerCase();
  if (format === 'png') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(501).json({ error: 'not_implemented', message: 'PNG output is not enabled. Use SVG — it scales losslessly via ?size=.' });
    return;
  }

  let size = parseInt(q.size, 10);
  if (!size || size < 8) size = 128;
  if (size > 1024) size = 1024;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  // Provider lookups can be account-specific — don't share them at the CDN.
  if (q.provider || q.team_id) res.setHeader('Cache-Control', 'private, max-age=3600');
  else res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=604800');
  res.status(200).send(badgeSVG(r.club, size));
};
