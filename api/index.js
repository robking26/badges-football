/* GET /api  (also /v1) — public API info & quick-start (no key required). */
const { CLUBS, baseUrl } = require('../lib/badges');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600');
  const base = baseUrl(req);
  res.status(200).json({
    name: 'Footy Badge API',
    version: 'v1',
    clubs: CLUBS.length,
    description: 'Licence-free football club crests as SVG. CORS enabled; SVG scales to any size.',
    auth: {
      how: 'Pass an API key via ?key=, the x-api-key header, or Authorization: Bearer <key>.',
      demo_key: process.env.FBA_DISABLE_DEMO ? undefined : 'demo'
    },
    endpoints: {
      list: base + '/v1/clubs?q=arsenal&key=demo',
      club: base + '/v1/club/arsenal-fc?key=demo',
      badge: base + '/v1/badge/arsenal-fc.svg?key=demo&size=64'
    },
    params: {
      '/v1/clubs': ['q', 'country', 'league', 'limit (<=500)', 'offset', 'key'],
      '/v1/badge/{slug}.svg': ['size (8-1024)', 'key']
    },
    embed_example: '<img src="' + base + '/v1/badge/arsenal-fc.svg?key=demo&size=48" alt="Arsenal">'
  });
};
