/* GET /api/club/{slug}  (also /v1/club/{slug})
   Canonical team record for a single team. The path segment may be a team slug
   or a canonical Badges ID. Params: ?key= */
const { BY_SLUG, baseUrl, authorize, cors } = require('../../lib/badges');
const { BY_ID, teamRecord } = require('../../lib/providers');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;

  let slug = String((req.query && req.query.slug) || '').replace(/\.(svg|png|json)$/i, '');
  const c = BY_SLUG[slug] || BY_ID[slug];
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!c) {
    res.status(404).json({ error: 'not_found', message: 'No team with slug or badges_id "' + slug + '".' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.status(200).json(teamRecord(c, baseUrl(req)));
};
