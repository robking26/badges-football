/* /api/mappings  (also /v1/mappings) — a client's own linked providers.
   Authenticated with the client's API key.
     GET               -> list linked providers + team counts
     DELETE ?provider= -> unlink a provider
   Requires the Upstash store. */
const { authorize, cors } = require('../../lib/badges');
const store = require('../../lib/store');
const { listOwnerProviders, clearOwnerProvider } = require('../../lib/providers');

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  const owner = req.apiKey && req.apiKey.owner;
  if (!store.enabled()) { res.status(409).json({ error: 'store_unavailable', message: 'Provider linking requires the persistence store (Upstash).' }); return; }

  if (req.method === 'GET') {
    const providers = await listOwnerProviders(owner);
    res.status(200).json({ providers: providers, total_teams: providers.reduce((s, p) => s + p.teams, 0) });
    return;
  }

  if (req.method === 'DELETE') {
    const provider = String((req.query && req.query.provider) || '').trim().toLowerCase();
    if (!provider) { res.status(400).json({ error: 'bad_request', message: 'provider is required.' }); return; }
    await clearOwnerProvider(owner, provider);
    res.status(200).json({ ok: true, unlinked: provider });
    return;
  }

  res.status(405).json({ error: 'method_not_allowed' });
};
