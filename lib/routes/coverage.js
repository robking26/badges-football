/* POST /v1/coverage — public pre-sales coverage check. Paste a team list and
   get back how many map to a Badges asset, plus the unmatched teams. No account
   or store needed; matches only, stores nothing. Lightly IP-rate-limited.
   Body: { csv } (header row) or { names: [...] } or { rows: [{name,country?,league?}] } */
const ratelimit = require('../ratelimit');
const { buildIndex, matchOne, parseCSV } = require('../match');

// Parse a pasted CSV into {name,country?,league?} rows. Unlike the import
// parser, only a name column is required (no id needed for a coverage check).
function coverageCsvRows(text) {
  const table = parseCSV(text);
  if (table.length < 2) return { error: 'CSV needs a header row and at least one team.' };
  const header = table[0].map(h => h.trim().toLowerCase());
  const pick = opts => { for (const o of opts) { const i = header.indexOf(o); if (i !== -1) return i; } return -1; };
  const iName = pick(['name', 'team', 'team_name', 'club']);
  const iCountry = pick(['country', 'nation']);
  const iLeague = pick(['league', 'competition', 'comp']);
  if (iName === -1) return { error: 'CSV needs a "name" column. Found: ' + header.join(', ') };
  const rows = table.slice(1).map(r => ({
    name: (r[iName] || '').trim(),
    country: iCountry !== -1 ? (r[iCountry] || '').trim() : '',
    league: iLeague !== -1 ? (r[iLeague] || '').trim() : ''
  }));
  return { rows: rows };
}

const MAX_ROWS = 20000;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}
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
function looksLikeCSV(text) {
  const first = String(text).split('\n')[0] || '';
  return first.indexOf(',') !== -1 && /(^|,)\s*(name|team|team_name|club)\s*(,|$)/i.test(first);
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' }); return; }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  try {
    const rl = await ratelimit.consume({ owner: 'coverage:' + ip, rpm: 20, daily: 300 });
    if (!rl.ok) { res.setHeader('Retry-After', String(rl.retryAfter || 60)); res.status(429).json({ error: 'rate_limited', message: 'Too many checks — try again shortly.' }); return; }
  } catch (e) { /* fail open */ }

  const body = await readBody(req);
  let rows = [];
  if (Array.isArray(body.rows)) {
    rows = body.rows.map(r => ({ name: String(r.name || r.team || r.team_name || '').trim(), country: String(r.country || '').trim(), league: String(r.league || '').trim() }));
  } else if (Array.isArray(body.names)) {
    rows = body.names.map(n => ({ name: String(n || '').trim() }));
  } else if (typeof body.csv === 'string' && body.csv.trim()) {
    if (looksLikeCSV(body.csv)) {
      const parsed = coverageCsvRows(body.csv);
      if (parsed.error) { res.status(400).json({ error: 'invalid_csv', message: parsed.error }); return; }
      rows = parsed.rows;
    } else {
      rows = body.csv.split('\n').map(l => ({ name: l.trim() }));
    }
  } else {
    res.status(400).json({ error: 'no_input', message: 'Provide csv, names[] or rows[].' }); return;
  }

  rows = rows.filter(r => r.name);
  if (!rows.length) { res.status(400).json({ error: 'no_input', message: 'No team names found.' }); return; }
  if (rows.length > MAX_ROWS) { res.status(413).json({ error: 'too_many_rows', message: 'Max ' + MAX_ROWS + ' teams per check.' }); return; }

  const idx = buildIndex();
  let matched = 0, ambiguousCount = 0, unmatchedCount = 0;
  const matchedSample = [], ambiguous = [], unmatched = [];
  const seenTeam = {};
  for (const row of rows) {
    const m = matchOne(idx, row);
    if (m.status === 'matched') {
      matched++;
      if (matchedSample.length < 12 && !seenTeam[m.id]) { seenTeam[m.id] = 1; matchedSample.push({ input: row.name, team: m.team, badges_id: m.id }); }
    } else if (m.status === 'ambiguous') {
      ambiguousCount++;
      if (ambiguous.length < 500) ambiguous.push({ name: row.name, options: m.options });
    } else {
      unmatchedCount++;
      if (unmatched.length < 2000) unmatched.push(row.name);
    }
  }
  const total = rows.length;

  res.status(200).json({
    total: total,
    matched: matched,
    ambiguous: ambiguousCount,
    unmatched: unmatchedCount,
    coverage_pct: total ? Math.round((matched / total) * 1000) / 10 : 0,
    matched_sample: matchedSample,
    ambiguous_sample: ambiguous,
    unmatched_list: unmatched,
    unmatched_truncated: unmatchedCount > unmatched.length
  });
};
