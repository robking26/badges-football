/* GET /api/clubs  (also /v1/clubs)
   Search / list clubs. Params: ?q= ?country= ?league= ?limit= ?offset= ?key= */
const { CLUBS, slugify, baseUrl, authorize, cors } = require('../lib/badges');
const { idOf, providerIdsFor } = require('../lib/providers');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;

  const q = (req.query.q || '').toString().toLowerCase();
  const country = (req.query.country || '').toString().toLowerCase();
  const league = (req.query.league || '').toString().toLowerCase();
  let limit = parseInt(req.query.limit, 10); if (!limit || limit < 1) limit = 50; if (limit > 500) limit = 500;
  let offset = parseInt(req.query.offset, 10); if (!offset || offset < 0) offset = 0;

  let list = CLUBS;
  if (q) list = list.filter(c => c.s.toLowerCase().includes(q));
  if (country) list = list.filter(c => c.c.toLowerCase() === country);
  if (league) list = list.filter(c => c.lg.toLowerCase() === league);

  const total = list.length;
  const base = baseUrl(req);
  const results = list.slice(offset, offset + limit).map(c => {
    const sl = slugify(c.s);
    const rec = {
      badges_id: idOf(c), slug: sl, name: c.s, country: c.c, league: c.lg,
      colours: { primary: c.sf, secondary: c.ss, stroke: c.bs },
      svg: base + '/v1/badge/' + sl + '.svg'
    };
    const pv = providerIdsFor(c);
    if (Object.keys(pv).length) rec.providers = pv;
    return rec;
  });

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.status(200).json({ total: total, count: results.length, limit: limit, offset: offset, results: results });
};
