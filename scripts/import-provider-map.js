#!/usr/bin/env node
/* Operator CLI: bulk-import a data provider's team IDs into the GLOBAL mapping
   (provider-mappings.json). Uses the same matching as the self-service import
   endpoint (lib/match.js). Dry-run by default; --write to apply.

   Usage:
     node scripts/import-provider-map.js --provider opta --csv acme-opta.csv
     node scripts/import-provider-map.js --provider opta --csv acme-opta.csv --write

   For per-client, no-redeploy linking, clients use POST /v1/mappings/import
   (or the library's "Connect data" panel) instead. */

const fs = require('fs');
const path = require('path');
const { buildIndex, matchOne, csvToRows } = require('../lib/match');

function arg(names, def) { for (const n of names) { const i = process.argv.indexOf(n); if (i !== -1 && process.argv[i + 1] != null) return process.argv[i + 1]; } return def; }
const has = f => process.argv.indexOf(f) !== -1;

const provider = String(arg(['--provider', '-p'], '')).trim().toLowerCase();
const csvPath = arg(['--csv', '-c'], '');
const write = has('--write');
const outPath = path.resolve(__dirname, '..', arg(['--out'], 'provider-mappings.json'));
if (!provider) { console.error('--provider is required (e.g. opta).'); process.exit(1); }
if (!csvPath) { console.error('--csv <file> is required.'); process.exit(1); }

const parsed = csvToRows(fs.readFileSync(path.resolve(csvPath), 'utf8'), provider);
if (parsed.error) { console.error(parsed.error); process.exit(1); }
const rows = parsed.rows.filter(r => r.id && r.name);

const idx = buildIndex();
const mapping = {}, ambiguous = [], unmatched = [], matched = [];
for (const row of rows) {
  const m = matchOne(idx, row);
  if (m.status === 'matched') { mapping[row.id] = m.id; matched.push({ id: row.id, name: row.name, team: m.team }); }
  else if (m.status === 'ambiguous') ambiguous.push({ id: row.id, name: row.name, options: m.options });
  else unmatched.push({ id: row.id, name: row.name });
}

console.log('\nProvider: ' + provider + '   rows: ' + rows.length);
console.log('  matched:    ' + matched.length);
console.log('  ambiguous:  ' + ambiguous.length);
console.log('  unmatched:  ' + unmatched.length);
if (ambiguous.length) { console.log('\nAmbiguous (add country/league columns):'); ambiguous.slice(0, 20).forEach(a => console.log('  [' + a.id + '] "' + a.name + '" -> ' + a.options.join(', '))); }
if (unmatched.length) { console.log('\nUnmatched:'); unmatched.slice(0, 20).forEach(u => console.log('  [' + u.id + '] "' + u.name + '"')); }

if (!write) { console.log('\nDry run — nothing written. Re-run with --write to merge ' + matched.length + ' mapping(s) into ' + path.basename(outPath) + '.\n'); process.exit(0); }

let storeObj = { note: '', providers: [], mappings: {} };
try { storeObj = JSON.parse(fs.readFileSync(outPath, 'utf8')); } catch (e) {}
storeObj.providers = storeObj.providers || [];
storeObj.mappings = storeObj.mappings || {};
if (!storeObj.providers.some(p => p.id === provider)) storeObj.providers.push({ id: provider, name: provider.charAt(0).toUpperCase() + provider.slice(1), status: 'imported', description: 'Imported team-ID mapping.' });
storeObj.mappings[provider] = Object.assign({}, storeObj.mappings[provider], mapping);
fs.writeFileSync(outPath, JSON.stringify(storeObj, null, 2) + '\n');
console.log('\nWrote ' + matched.length + ' mapping(s) for "' + provider + '" to ' + path.basename(outPath) + '. Redeploy to publish.\n');
