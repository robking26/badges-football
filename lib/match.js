/* Shared team-matching for provider onboarding — used by the self-service
   import endpoint and the operator CLI. Maps a provider's { id, name, country?,
   league? } rows to canonical Badges teams (badges_id). Zero dependencies. */

const providers = require('./providers');
const { slugify } = require('./badges');

// Common league/club prefixes & suffixes to ignore when comparing names.
// Applied to the SLUG (post-accent-fold) so "Balompié" -> "balompie" is caught.
const STOP = new Set(['fc','afc','cf','cfc','sc','ac','as','ss','ssc','us','club','calcio','futbol','football','cd','ud','sd','ca','rc','rcd','de','del','athletic','balompie','sv','vfl','vfb','bk','if','fk','kv','sk','acf','losc','sl','ogc','rcd','ssd']);
function tokens(s) { return slugify(String(s)).split('-').filter(t => t && !STOP.has(t)); }
function core(s) { return tokens(s).join('-'); }

// Curated aliases for well-known short forms whose surface name shares no
// distinctive token with the canonical name. slug(input) -> badges_id.
const ALIASES = {
  'athletic-club': 'athletic-bilbao',
  'inter': 'inter-milan', 'internazionale': 'inter-milan',
  'spurs': 'tottenham-hotspur',
  'wolves': 'wolverhampton-wanderers',
  'man-utd': 'manchester-united', 'man-united': 'manchester-united',
  'man-city': 'manchester-city',
  'psg': 'paris-saint-germain',
  'ajax': 'ajax-amsterdam',
  'lyon': 'olympique-lyon', 'olympique-lyonnais': 'olympique-lyon',
  'union-sg': 'union-saint-gilloise', 'royale-union-saint-gilloise': 'union-saint-gilloise',
  'rusg': 'union-saint-gilloise', 'union-st-gilloise': 'union-saint-gilloise',
  'fc-kobenhavn': 'fc-copenhagen', 'kobenhavn': 'fc-copenhagen', 'copenhagen': 'fc-copenhagen',
  'fck': 'fc-copenhagen'
};

// Build name indexes over the canonical teams (ids match what the API resolves).
function buildIndex() {
  const byName = new Map();   // slug(name) -> [{id, club}]
  const byCore = new Map();   // slug(name minus common tokens) -> [{id, club}]
  const byToken = new Map();  // token -> [{id, club, toks:Set}]
  const byId = providers.BY_ID;
  for (const id of Object.keys(byId)) {
    const club = byId[id];
    const k1 = slugify(club.s); (byName.get(k1) || byName.set(k1, []).get(k1)).push({ id, club });
    const k2 = core(club.s); if (k2) (byCore.get(k2) || byCore.set(k2, []).get(k2)).push({ id, club });
    const toks = tokens(club.s); const set = new Set(toks); const entry = { id, club, toks: set };
    toks.forEach(t => { (byToken.get(t) || byToken.set(t, []).get(t)).push(entry); });
  }
  // 'athletic' is stripped by STOP, so index Athletic Club explicitly by alias only.
  return { byName, byCore, byToken, byId };
}

function disambiguate(cands, country, league) {
  let out = cands;
  if (country) { const cy = slugify(country); const f = out.filter(x => slugify(x.club.c) === cy); if (f.length) out = f; }
  if (out.length > 1 && league) { const lg = slugify(league); const f = out.filter(x => slugify(x.club.lg) === lg); if (f.length) out = f; }
  return out;
}

// candidates whose token set is a superset of the input's tokens (input ⊆ club)
function subsetCandidates(idx, toks) {
  if (!toks.length) return [];
  // start from the rarest token's postings, then require all input tokens present
  let pool = null;
  for (const t of toks) {
    const list = idx.byToken.get(t) || [];
    if (pool === null || list.length < pool.length) pool = list;
  }
  if (!pool) return [];
  const seen = {};
  const out = [];
  for (const e of pool) {
    if (seen[e.id]) continue;
    if (toks.every(t => e.toks.has(t))) { seen[e.id] = 1; out.push(e); }
  }
  return out;
}

// Match one row -> { status: 'matched'|'ambiguous'|'unmatched', id?, team?, options? }
function matchOne(idx, row) {
  const name = String(row.name || '').trim();
  if (!name) return { status: 'unmatched' };
  const s = slugify(name);

  // 1) curated alias
  if (ALIASES[s] && idx.byId[ALIASES[s]]) {
    return { status: 'matched', id: ALIASES[s], team: idx.byId[ALIASES[s]].s };
  }
  // 2) exact slug, then 3) core (stop-words removed)
  let cands = idx.byName.get(s) || [];
  if (!cands.length) cands = idx.byCore.get(core(name)) || [];
  let narrowed = disambiguate(cands, row.country, row.league);
  if (narrowed.length === 1) return { status: 'matched', id: narrowed[0].id, team: narrowed[0].club.s };
  if (narrowed.length > 1) return { status: 'ambiguous', options: narrowed.slice(0, 5).map(x => x.id) };

  // 4) token-subset (input tokens ⊆ a unique club), guarded by uniqueness
  const sub = disambiguate(subsetCandidates(idx, tokens(name)), row.country, row.league);
  if (sub.length === 1) return { status: 'matched', id: sub[0].id, team: sub[0].club.s };
  if (sub.length > 1) return { status: 'ambiguous', options: sub.slice(0, 5).map(x => x.id) };

  return { status: 'unmatched' };
}

// Minimal CSV parser (quotes + commas). Returns array of rows (arrays).
function parseCSV(text) {
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else {
      if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\r') { /* skip */ }
      else field += c;
    }
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length && r.some(x => x.trim() !== ''));
}

function pick(header, opts) { for (const o of opts) { const i = header.indexOf(o); if (i !== -1) return i; } return -1; }

// Turn CSV text into row objects { id, name, country, league } for a provider.
function csvToRows(text, provider) {
  const rows = parseCSV(text);
  if (rows.length < 2) return { error: 'CSV needs a header row and at least one data row.' };
  const header = rows[0].map(h => h.trim().toLowerCase());
  const iId = pick(header, ['id', 'team_id', 'provider_id', provider + '_id', 'opta_id', 'sr_id', 'sportradar_id']);
  const iName = pick(header, ['name', 'team', 'team_name', 'club']);
  const iCountry = pick(header, ['country', 'nation']);
  const iLeague = pick(header, ['league', 'competition', 'comp']);
  if (iId === -1 || iName === -1) return { error: 'CSV must have an id column and a name column. Found: ' + header.join(', ') };
  const out = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    out.push({
      id: (row[iId] || '').trim(),
      name: (row[iName] || '').trim(),
      country: iCountry !== -1 ? (row[iCountry] || '').trim() : '',
      league: iLeague !== -1 ? (row[iLeague] || '').trim() : ''
    });
  }
  return { rows: out };
}

module.exports = { buildIndex, matchOne, parseCSV, csvToRows, core };
