/* GET /api/badge/{slug}.svg  (also /v1/badge/{slug}.svg)
   Returns a licence-free crest as SVG. Params: ?size=16..1024, ?key= */
const { BY_SLUG, badgeSVG, requireKey, cors } = require('../../lib/badges');

module.exports = (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!requireKey(req, res)) return;

  let slug = String((req.query && req.query.slug) || '');
  let format = 'svg';
  const m = slug.match(/\.(svg|png)$/i);
  if (m) { format = m[1].toLowerCase(); slug = slug.slice(0, -m[0].length); }

  const club = BY_SLUG[slug];
  if (!club) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(404).json({ error: 'not_found', message: 'No club with slug "' + slug + '". Try /api/clubs?q=… to find slugs.' });
    return;
  }

  if (format === 'png') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(501).json({ error: 'not_implemented', message: 'PNG output is not enabled. Use .svg — it scales losslessly to any size via ?size=.' });
    return;
  }

  let size = parseInt(req.query.size, 10);
  if (!size || size < 8) size = 128;
  if (size > 1024) size = 1024;

  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, immutable');
  res.status(200).send(badgeSVG(club, size));
};
