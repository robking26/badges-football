#!/usr/bin/env node
/* Bulk-import a data provider's team IDs and map them to canonical Badges
   teams. Feed it a CSV the client exports from their own licensed feed; it
   fuzzy-matches each row to a canonical team and merges the result into
   provider-mappings.json. Dry-run by default — pass --write to apply.

   Usage:
     node scripts/import-provider-map.js --provider opta --csv acme-opta.csv
     node scripts/import-provider-map.js --provider opta --csv acme-opta.csv --write

   CSV needs a header row. Recognised columns (case-insensitive, first match):
     id      : id | team_id | provider_id | opta_id | sr_id | <provider>_id
     name    : name | team | team_name | club
     country : country | nation           (optional, helps disambiguate)
     league  : league | competition | comp (optional, helps disambiguate)

   Provider team IDs come only from the client's own data — this script never
   invents them. Unmatched/ambiguous rows are reported for manual review. */

const fs = require('fs');
const path = require('path');
const providers = require('../lib/providers');
const { slugify } = require('../lib/badges');

function arg(names, def) {
  for (const n of names) { const i = process.argv.indexOf(n); if (i !== -1 && process.argv[i + 1] != null) return process.argv[i + 1]; }
  return def;
}
const has = f => process.argv.indexOf(f) !== -1;

const provider = String(arg(['--provider', '-p'], '')).trim().toLowerCase();
const csvPath = arg(['--csv', '-c'], '');
const write = has('--write');
const outPath = path.resolve(__dirname, '..', arg(['--out'], 'provider-mappings.json'));
if (!provider) { console.error('--provider is required (e.g. opta).'); process.exit(1); }
if (!csvPath) { console.error('--csv <file> is required.'); process.exit(1); }

/* ---- tiny CSV parser (handles quotes + commas) ---- */
function parseCSV(text) {
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else {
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

function pick(header, opts) {
  for (const o of opts) { const i = header.indexOf(o); if (i !== -1) return i; }
  return -1;
}

/* ---- canonical team indexes (ids match what the API resolves) ---- */
const byName = new Map();  // slug(name) -> [{id, club}]
const byCore = new Map();  // slug(name minus fc/afc/... ) -> [{id, club}]
const STOP = /\b(fc|afc|cf|sc|ac|as|ss|us|club|calcio|futbol|football|cd|ud|sv|vfl|vfb|bk|if|fk)\b/g;
function core(s) { return slugify(String(s).toLowerCase().replace(STOP, ' ')); }
for (const id of Object.keys(providers.BY_ID)) {
  const club = providers.BY_ID[id];
  const k1 = slugify(club.s); (byName.get(k1) || byName.set(k1, []).get(k1)).push({ id, club });
  const k2 = core(club.s); if (k2) (byCore.get(k2) || byCore.set(k2, []).get(k2)).push({ id, club });
}

function disambiguate(cands, country, league) {
  let out = cands;
  if (country) { const cy = slugify(country); const f = out.filter(x => slugify(x.club.c) === cy); if (f.length) out = f; }
  if (out.length > 1 && league) { const lg = slugify(league); const f = out.filter(x => slugify(x.club.lg) === lg); if (f.length) out = f; }
  return out;
}

/* ---- run ---- */
const rows = parseCSV(fs.readFileSync(path.resolve(csvPath), 'utf8'));
if (rows.length < 2) { console.error('CSV has no data rows.'); process.exit(1); }
const header = rows[0].map(h => h.trim().toLowerCase());
const iId = pick(header, ['id', 'team_id', 'provider_id', provider + '_id', 'opta_id', 'sr_id', 'sportradar_id']);
const iName = pick(header, ['name', 'team', 'team_name', 'club']);
const iCountry = pick(header, ['country', 'nation']);
const iLeague = pick(header, ['league', 'competition', 'comp']);
if (iId === -1 || iName === -1) { console.error('CSV must have an id column and a name column. Found headers: ' + header.join(', ')); process.exit(1); }

const mapping = {}, matched = [], ambiguous = [], unmatched = [];
for (let r = 1; r < rows.length; r++) {
  const row = rows[r];
  const extId = (row[iId] || '').trim();
  const name = (row[iName] || '').trim();
  const country = iCountry !== -1 ? (row[iCountry] || '').trim() : '';
  const league = iLeague !== -1 ? (row[iLeague] || '').trim() : '';
  if (!extId || !name) continue;

  let cands = byName.get(slugify(name)) || [];
  if (!cands.length) cands = byCore.get(core(name)) || [];
  const narrowed = disambiguate(cands, country, league);

  if (narrowed.length === 1) {
    mapping[extId] = narrowed[0].id;
    matched.push({ extId, name, id: narrowed[0].id, team: narrowed[0].club.s });
  } else if (narrowed.length > 1) {
    ambiguous.push({ extId, name, options: narrowed.slice(0, 5).map(x => x.id) });
  } else {
    unmatched.push({ extId, name });
  }
}

console.log('\nProvider: ' + provider + '   CSV rows: ' + (rows.length - 1));
console.log('  matched:    ' + matched.length);
console.log('  ambiguous:  ' + ambiguous.length);
console.log('  unmatched:  ' + unmatched.length);
if (ambiguous.length) { console.log('\nAmbiguous (add country/league columns to disambiguate):'); ambiguous.slice(0, 20).forEach(a => console.log('  [' + a.extId + '] "' + a.name + '" -> ' + a.options.join(', '))); }
if (unmatched.length) { console.log('\nUnmatched (no canonical team found):'); unmatched.slice(0, 20).forEach(u => console.log('  [' + u.extId + '] "' + u.name + '"')); }

if (!write) {
  console.log('\nDry run — nothing written. Re-run with --write to merge ' + matched.length + ' mapping(s) into ' + path.basename(outPath) + '.\n');
  process.exit(0);
}

/* ---- merge + write ---- */
let store = { note: '', providers: [], mappings: {} };
try { store = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch (e) {}
store.providers = store.providers || [];
store.mappings = store.mappings || {};
if (!store.providers.some(p => p.id === provider)) {
  store.providers.push({ id: provider, name: provider.charAt(0).toUpperCase() + provider.slice(1), status: 'imported', description: 'Imported team-ID mapping.' });
}
store.mappings[provider] = Object.assign({}, store.mappings[provider], mapping);
fs.writeFileSync(outPath, JSON.stringify(store, null, 2) + '\n');
console.log('\nWrote ' + matched.length + ' mapping(s) for "' + provider + '" to ' + path.basename(outPath) + '. Redeploy to publish.\n');
