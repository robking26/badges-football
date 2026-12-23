/* GET /api  (also /v1) — public API info & quick-start (no key required). */
const { CLUBS, baseUrl } = require('../badges');
const { providers } = require('../providers');

module.exports = (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600');
  const base = baseUrl(req);
  res.status(200).json({
    name: 'badges.football API',
    version: 'v1',
    teams: CLUBS.length,
    description: 'Independent football team identity as SVG, delivered through one consistent visual system. Resolve teams by slug, canonical Badges ID, or the team IDs your sports-data provider already uses. CORS enabled; SVG scales to any size.',
    auth: {
      how: 'Pass your API key via ?key=, the x-api-key header, or Authorization: Bearer <key>.',
      free_self_serve: 'Keys are free and self-serve. Create one with POST /v1/signup { email }, or at https://badges.football. Each key has its own plan and rate limit; check yours at /v1/account.',
      license: 'Free for non-commercial use (PolyForm Noncommercial 1.0.0); source-available.',
      rate_limit_headers: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'Retry-After (on 429)'],
      demo_key: process.env.FBA_DISABLE_DEMO ? undefined : 'demo'
    },
    endpoints: {
      signup: base + '/v1/signup  (POST { email })',
      account: base + '/v1/account?key=demo',
      list: base + '/v1/clubs?q=blackburn&key=demo',
      team: base + '/v1/club/blackburn-rovers?key=demo',
      badge: base + '/v1/badge/blackburn-rovers.svg?key=demo&size=64',
      resolve: base + '/v1/teams/resolve?slug=blackburn-rovers&key=demo',
      resolve_by_provider: base + '/v1/teams/resolve?provider=opta&team_id=OPTA-DEMO-BLBR&key=demo',
      badge_by_provider: base + '/v1/badge?provider=opta&team_id=OPTA-DEMO-BLBR&key=demo&size=64',
      providers: base + '/v1/providers?key=demo'
    },
    params: {
      '/v1/clubs': ['q', 'country', 'league', 'limit (<=500)', 'offset', 'key'],
      '/v1/club/{slug|badges_id}': ['key'],
      '/v1/badge/{slug|badges_id}.svg': ['size (8-1024)', 'key'],
      '/v1/badge': ['provider & team_id', 'badges_id', 'slug', 'size (8-1024)', 'format=svg', 'key'],
      '/v1/teams/resolve': ['provider & team_id', 'provider & team_ids (bulk, csv)', 'badges_id', 'slug', 'key'],
      '/v1/providers': ['key']
    },
    provider_mapping: {
      description: 'Resolve the team IDs from your existing sports-data feed to a canonical Badges asset. Extensible to any provider without schema changes.',
      supported: providers().map(p => p.id),
      note: 'Provider names are for interoperability only; no affiliation is implied and seeded IDs are placeholders.'
    },
    embed_example: '<img src="' + base + '/v1/badge/blackburn-rovers.svg?key=demo&size=48" alt="Blackburn Rovers">'
  });
};
