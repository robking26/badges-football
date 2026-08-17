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
const { resolveOneAsync, resolveProviderAny, ownerHasProvider, hasProvider, teamRecord } = require('../../lib/providers');
const ratelimit = require('../../lib/ratelimit');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const q = req.query || {};
  const base = baseUrl(req);
  const owner = req.apiKey && req.apiKey.owner;

  // ---- bulk: provider + team_ids ----
  const bulkRaw = q.team_ids != null ? String(q.team_ids) : '';
  if (bulkRaw) {
    const provider = String(q.provider || '');
    if (!provider) { res.status(400).json({ error: 'bad_request', message: 'team_ids requires provider.' }); return; }
    if (!hasProvider(provider) && !(await ownerHasProvider(owner, provider))) {
      res.status(400).json({ error: 'unknown_provider', message: 'Unknown provider "' + provider + '". See /v1/providers, or link it via /v1/mappings/import.' }); return;
    }
    const ids = bulkRaw.split(',').map(s => s.trim()).filter(Boolean).slice(0, 500);
    const resolved = [], unmatched = [];
    for (const id of ids) {
      const club = await resolveProviderAny(owner, provider, id);
      if (club) resolved.push(Object.assign({ query: { provider: provider, team_id: id } }, teamRecord(club, base)));
      else unmatched.push(id);
    }
    if (resolved.length) await ratelimit.bumpProvider(owner, provider.toLowerCase());
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ provider: provider, requested: ids.length, matched: resolved.length, unmatched: unmatched, results: resolved });
    return;
  }

  // ---- single ----
  const r = await resolveOneAsync(q, owner);
  if (r.error) { res.status(r.error === 'not_found' ? 404 : 400).json({ error: r.error, message: r.message }); return; }
  if (q.provider) await ratelimit.bumpProvider(owner, String(q.provider).toLowerCase());
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json(Object.assign({ matched: r.matched }, teamRecord(r.club, base)));
};
