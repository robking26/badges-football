/* GET /api/badge/{slug}.svg  (also /v1/badge/{slug}.svg)
   Returns a team crest as SVG. The path segment may be a team slug or a
   canonical Badges ID. Params: ?size=16..1024, ?key= */
const { BY_SLUG, badgeSVG, authorize, cors } = require('../badges');
const { BY_ID } = require('../providers');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;

  let slug = String((req.query && req.query.slug) || '');
  let format = 'svg';
  const m = slug.match(/\.(svg|png)$/i);
  if (m) { format = m[1].toLowerCase(); slug = slug.slice(0, -m[0].length); }

  const club = BY_SLUG[slug] || BY_ID[slug];
  if (!club) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(404).json({ error: 'not_found', message: 'No team with slug or badges_id "' + slug + '". Try /v1/clubs?q=… or /v1/teams/resolve.' });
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
  // Revalidatable, not immutable: a crest can change when its curated colours
  // are re-edited, so browsers must be able to pick that up (via ETag) instead
  // of pinning a stale copy. Stays CDN-cached and fast; Vercel purges on deploy.
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=604800');
  res.status(200).send(badgeSVG(club, size));
};
