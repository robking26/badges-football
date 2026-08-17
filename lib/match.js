/* Shared team-matching for provider onboarding — used by the self-service
   import endpoint and the operator CLI. Maps a provider's { id, name, country?,
   league? } rows to canonical Badges teams (badges_id). Zero dependencies. */

const providers = require('./providers');
const { slugify } = require('./badges');

const STOP = /\b(fc|afc|cf|sc|ac|as|ss|us|club|calcio|futbol|football|cd|ud|sv|vfl|vfb|bk|if|fk)\b/g;
function core(s) { return slugify(String(s).toLowerCase().replace(STOP, ' ')); }

// Build name indexes over the canonical teams (ids match what the API resolves).
function buildIndex() {
  const byName = new Map();  // slug(name) -> [{id, club}]
  const byCore = new Map();  // slug(name minus common tokens) -> [{id, club}]
  for (const id of Object.keys(providers.BY_ID)) {
    const club = providers.BY_ID[id];
    const k1 = slugify(club.s); (byName.get(k1) || byName.set(k1, []).get(k1)).push({ id, club });
    const k2 = core(club.s); if (k2) (byCore.get(k2) || byCore.set(k2, []).get(k2)).push({ id, club });
  }
  return { byName, byCore };
}

function disambiguate(cands, country, league) {
  let out = cands;
  if (country) { const cy = slugify(country); const f = out.filter(x => slugify(x.club.c) === cy); if (f.length) out = f; }
  if (out.length > 1 && league) { const lg = slugify(league); const f = out.filter(x => slugify(x.club.lg) === lg); if (f.length) out = f; }
  return out;
}

// Match one row -> { status: 'matched'|'ambiguous'|'unmatched', id?, team?, options? }
function matchOne(idx, row) {
  const name = String(row.name || '').trim();
  if (!name) return { status: 'unmatched' };
  let cands = idx.byName.get(slugify(name)) || [];
  if (!cands.length) cands = idx.byCore.get(core(name)) || [];
  const narrowed = disambiguate(cands, row.country, row.league);
  if (narrowed.length === 1) return { status: 'matched', id: narrowed[0].id, team: narrowed[0].club.s };
  if (narrowed.length > 1) return { status: 'ambiguous', options: narrowed.slice(0, 5).map(x => x.id) };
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
