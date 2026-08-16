/* GET /api/teams/resolve  (also /v1/teams/resolve)
   Resolve external identity to a canonical Badges team record (no image).
   Single:
     ?provider=opta&team_id=…        resolve via provider mapping
     ?badges_id=…                     resolve by Badges ID
     ?slug=…                          resolve by slug
   Bulk (provider mapping):
     ?provider=opta&team_ids=a,b,c    resolve many at once
   Params: key=
   Returns the canonical record incl. providers{} and asset URLs; unmatched
   provider IDs are reported so callers can flag gaps in their coverage. */
const { baseUrl, authorize, cors } = require('../../lib/badges');
const { resolveOne, resolveProvider, hasProvider, teamRecord } = require('../../lib/providers');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const q = req.query || {};
  const base = baseUrl(req);

  // ---- bulk: provider + team_ids ----
  const bulkRaw = q.team_ids != null ? String(q.team_ids) : '';
  if (bulkRaw) {
    const provider = String(q.provider || '');
    if (!provider) { res.status(400).json({ error: 'bad_request', message: 'team_ids requires provider.' }); return; }
    if (!hasProvider(provider)) { res.status(400).json({ error: 'unknown_provider', message: 'Unknown provider "' + provider + '". See /v1/providers.' }); return; }
    const ids = bulkRaw.split(',').map(s => s.trim()).filter(Boolean).slice(0, 500);
    const resolved = [], unmatched = [];
    for (const id of ids) {
      const club = resolveProvider(provider, id);
      if (club) resolved.push(Object.assign({ query: { provider: provider, team_id: id } }, teamRecord(club, base)));
      else unmatched.push(id);
    }
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
    res.status(200).json({ provider: provider, requested: ids.length, matched: resolved.length, unmatched: unmatched, results: resolved });
    return;
  }

  // ---- single ----
  const r = resolveOne(q);
  if (r.error) { res.status(r.error === 'not_found' ? 404 : 400).json({ error: r.error, message: r.message }); return; }
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.status(200).json(Object.assign({ matched: r.matched }, teamRecord(r.club, base)));
};
