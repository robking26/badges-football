/* GET /api/club/{slug}  (also /v1/club/{slug})
   Metadata for a single club. Params: ?key= */
const { BY_SLUG, badgeSVG, baseUrl, requireKey, cors } = require('../../lib/badges');

module.exports = (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!requireKey(req, res)) return;

  let slug = String((req.query && req.query.slug) || '').replace(/\.(svg|png|json)$/i, '');
  const c = BY_SLUG[slug];
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (!c) {
    res.status(404).json({ error: 'not_found', message: 'No club with slug "' + slug + '".' });
    return;
  }
  const base = baseUrl(req);
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.status(200).json({
    slug: slug,
    name: c.s,
    country: c.c,
    league: c.lg,
    colours: { primary: c.sf, secondary: c.ss, shimmer: c.sh, stroke: c.bs },
    svg: base + '/api/badge/' + slug + '.svg',
    sizes: [16, 24, 32, 64].reduce((o, s) => { o[s] = base + '/api/badge/' + slug + '.svg?size=' + s; return o; }, {})
  });
};
