/* Data-integrity checks for the club dataset (window.DATA in library.html).
   Fails loudly (non-zero exit) on hard errors; warns on soft issues.
   Optional: pass a "before" snapshot path to assert IDs/colours were preserved:
     node scripts/integrity-check.js [before-ids.json]
*/
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { slugify } = require(path.join(ROOT, 'lib/badges.js'));

const html = fs.readFileSync(path.join(ROOT, 'library.html'), 'utf8');
const DATA = JSON.parse(html.match(/window\.DATA\s*=\s*(\[[\s\S]*?\]);/)[1]);

const HEX = /^#[0-9A-Fa-f]{6}$/;
const errors = [], warnings = [];
const E = m => errors.push(m), W = m => warnings.push(m);

// 1) unique numeric ids
const ids = new Map();
for (const c of DATA) {
  if (c.i == null) E(`club "${c.s}" has no numeric id`);
  if (ids.has(c.i)) E(`duplicate id ${c.i}: "${c.s}" & "${ids.get(c.i)}"`);
  else ids.set(c.i, c.s);
}

// 2) duplicate normalized name within the same country
const nc = new Map();
for (const c of DATA) {
  const k = slugify(c.s) + '|' + slugify(c.c || '');
  if (nc.has(k)) W(`duplicate name+country: "${c.s}" (${c.c}) ids ${nc.get(k)} & ${c.i}`);
  else nc.set(k, c.i);
}

// 3) duplicate slug + league relationship
const sl = new Map();
for (const c of DATA) {
  const k = slugify(c.s) + '|' + slugify(c.lg || '');
  if (sl.has(k)) W(`duplicate slug+league: "${c.s}" / ${c.lg} ids ${sl.get(k)} & ${c.i}`);
  else sl.set(k, c.i);
}

// 4) colour validity — primary/secondary required, all present colours valid hex
for (const c of DATA) {
  for (const f of ['p', 's2', 'sf', 'ss', 'sh', 'bs']) {
    if (c[f] == null || c[f] === '') { if (f === 'p' || f === 's2') E(`club #${c.i} "${c.s}" missing ${f}`); }
    else if (!HEX.test(c[f])) E(`club #${c.i} "${c.s}" invalid hex ${f}=${c[f]}`);
  }
  if (c.t3 != null && c.t3 !== '' && !HEX.test(c.t3)) E(`club #${c.i} "${c.s}" invalid tertiary hex t3=${c.t3}`);
}

// 5) still-parked clubs (soft — many are legit lower-league/unmapped)
const parked = DATA.filter(c => /^(other|unclassified|non-league|other \/ non-league)$/i.test((c.lg || '').trim()) || /^(unclassified|other)$/i.test((c.c || '').trim()));
if (parked.length) W(`${parked.length} clubs still in a parking league/country ("Other / Non-League" / "Unclassified")`);

// 6) provider-mappings referential integrity (orphans)
try {
  const pm = require(path.join(ROOT, 'provider-mappings.json'));
  const { BY_ID } = require(path.join(ROOT, 'lib/providers.js'));
  const seenProv = {};
  const mappings = pm.mappings || {};
  for (const provider of Object.keys(mappings)) {
    const map = mappings[provider]; if (!map || typeof map !== 'object') continue;
    for (const providerId of Object.keys(map)) {
      const badgesId = map[providerId];
      if (!BY_ID[badgesId]) W(`provider-mapping orphan: ${provider}/${providerId} -> "${badgesId}" (no such badges_id)`);
      const pk = provider + '|' + providerId;
      if (seenProv[pk]) W(`duplicate provider id ${provider}/${providerId}`); else seenProv[pk] = 1;
    }
  }
} catch (e) { /* mappings optional */ }

// 7) preservation vs before-snapshot (ids + colours must be intact)
const snap = process.argv[2];
if (snap && fs.existsSync(snap)) {
  const before = JSON.parse(fs.readFileSync(snap, 'utf8'));
  const now = new Map(DATA.map(c => [c.i, c]));
  let missing = 0, recolored = 0;
  for (const b of before) {
    const c = now.get(b.i);
    if (!c) { E(`PRESERVATION: id ${b.i} "${b.s}" disappeared`); missing++; continue; }
    if (c.p !== b.p || c.s2 !== b.s2) { E(`PRESERVATION: id ${b.i} "${b.s}" colours changed ${b.p}/${b.s2} -> ${c.p}/${c.s2}`); recolored++; }
  }
  console.log(`preservation check vs snapshot: ${before.length} clubs, ${missing} missing, ${recolored} recoloured`);
}

console.log(`\nDATASET: ${DATA.length} clubs`);
console.log(`ERRORS  : ${errors.length}`);
errors.slice(0, 40).forEach(m => console.log('  ✗ ' + m));
if (errors.length > 40) console.log(`  ... +${errors.length - 40} more`);
console.log(`WARNINGS: ${warnings.length}`);
warnings.slice(0, 25).forEach(m => console.log('  ⚠ ' + m));
if (warnings.length > 25) console.log(`  ... +${warnings.length - 25} more`);

process.exit(errors.length ? 1 : 0);
