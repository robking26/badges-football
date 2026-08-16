/* GET /api/providers  (also /v1/providers)
   List the data-provider mappings Badges supports. Provider names identify
   third-party feeds for interoperability only — no affiliation is implied and
   seeded IDs are placeholders. Params: key= */
const { authorize, cors } = require('../lib/badges');
const { providers, STORE } = require('../lib/providers');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600');
  res.status(200).json({
    note: STORE.note || '',
    count: providers().length,
    providers: providers(),
    usage: {
      resolve: '/v1/teams/resolve?provider={id}&team_id={teamId}&key=demo',
      badge: '/v1/badge?provider={id}&team_id={teamId}.svg&key=demo',
      bulk: '/v1/teams/resolve?provider={id}&team_ids=a,b,c&key=demo'
    }
  });
};
