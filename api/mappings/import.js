/* POST /api/mappings/import  (also /v1/mappings/import)
   Self-service provider linking. A client sends their provider's team list and
   Badges maps it to canonical teams and stores it against their account — live
   immediately, no redeploy. Authenticated with the client's API key.
   Body (JSON):
     { "provider": "opta", "rows": [ { "id": "123", "name": "Blackburn Rovers",
       "country": "England", "league": "Championship" }, ... ] }
   or { "provider": "opta", "csv": "id,name,country,league\n123,Blackburn Rovers,England,Championship\n..." }
   Returns a match report; matched rows are stored. Requires the Upstash store. */
const { authorize, cors } = require('../../lib/badges');
const store = require('../../lib/store');
const { storeOwnerMappings } = require('../../lib/providers');
const { buildIndex, matchOne, csvToRows } = require('../../lib/match');

const MAX_ROWS = 20000;

function readBody(req) {
  return new Promise(resolve => {
    if (req.body != null) {
      if (typeof req.body === 'string') { try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); } }
      return resolve(req.body);
    }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 8 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!(await authorize(req, res))) return;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' }); return; }

  const owner = req.apiKey && req.apiKey.owner;
  if (!store.enabled()) { res.status(409).json({ error: 'store_unavailable', message: 'Self-service provider linking requires the persistence store (Upstash) to be configured.' }); return; }

  const body = await readBody(req);
  const provider = String(body.provider || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(provider)) { res.status(400).json({ error: 'invalid_provider', message: 'provider must be a short slug (e.g. "opta", "sportradar", "inhouse").' }); return; }

  let rows = [];
  if (Array.isArray(body.rows)) {
    rows = body.rows.map(r => ({ id: String(r.id != null ? r.id : (r.team_id != null ? r.team_id : '')).trim(), name: String(r.name || r.team || r.team_name || '').trim(), country: String(r.country || '').trim(), league: String(r.league || r.competition || '').trim() }));
  } else if (typeof body.csv === 'string' && body.csv.trim()) {
    const parsed = csvToRows(body.csv, provider);
    if (parsed.error) { res.status(400).json({ error: 'invalid_csv', message: parsed.error }); return; }
    rows = parsed.rows;
  } else {
    res.status(400).json({ error: 'no_rows', message: 'Provide rows[] or csv.' }); return;
  }
  rows = rows.filter(r => r.id && r.name);
  if (!rows.length) { res.status(400).json({ error: 'no_rows', message: 'No usable rows (each needs an id and a name).' }); return; }
  if (rows.length > MAX_ROWS) { res.status(413).json({ error: 'too_many_rows', message: 'Max ' + MAX_ROWS + ' rows per import.' }); return; }

  const idx = buildIndex();
  const mapping = {}, ambiguous = [], unmatched = [];
  for (const row of rows) {
    const m = matchOne(idx, row);
    if (m.status === 'matched') mapping[row.id] = m.id;
    else if (m.status === 'ambiguous') ambiguous.push({ id: row.id, name: row.name, options: m.options });
    else unmatched.push({ id: row.id, name: row.name });
  }

  const dryRun = body.preview === true || body.dryRun === true;
  let stored = 0;
  if (!dryRun && Object.keys(mapping).length) stored = await storeOwnerMappings(owner, provider, mapping);

  res.status(200).json({
    ok: true,
    dry_run: dryRun,
    provider: provider,
    requested: rows.length,
    matched: Object.keys(mapping).length,
    stored: stored,
    ambiguous_count: ambiguous.length,
    unmatched_count: unmatched.length,
    ambiguous: ambiguous.slice(0, 100),
    unmatched: unmatched.slice(0, 100),
    example: Object.keys(mapping).length ? ('/v1/badge?provider=' + provider + '&team_id=' + Object.keys(mapping)[0]) : null
  });
};
