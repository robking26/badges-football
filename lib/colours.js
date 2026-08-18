/* Canonical mapping from a club's semantic colours (primary / secondary /
   tertiary) to the four badge shape layers. Ported verbatim from the original
   generator (scripts/colours.py) so editing p/s2/t3 deterministically drives
   the crest:
     shieldFill (sf)   = primary
     shieldStroke (ss) = secondary
     shimmer (sh)      = secondary
     badgeStroke (bs)  = contrast colour (tertiary unless it's white or equal to
                         secondary; falls back primary -> secondary -> black so
                         the outer trim is never an invisible near-white).
   Zero dependencies; used by the server (admin-library), the browser editor,
   and one-off normalisation. */

function normHex(h) {
  h = String(h == null ? '' : h).trim().replace(/^#/, '').toUpperCase();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  return '#' + h;
}
function isNearWhite(hex) {
  const h = String(hex).replace(/^#/, '');
  return parseInt(h.slice(0, 2), 16) >= 250 && parseInt(h.slice(2, 4), 16) >= 250 && parseInt(h.slice(4, 6), 16) >= 250;
}
function same(a, b) { return normHex(a) === normHex(b); }

function badgeStrokeColour(primary, secondary, tertiary) {
  let candidate;
  if (tertiary) {
    candidate = (same(tertiary, secondary) || isNearWhite(tertiary)) ? primary : tertiary;
  } else {
    candidate = primary;
  }
  if (same(candidate, primary) && isNearWhite(primary)) {
    candidate = secondary;
    if (isNearWhite(secondary)) candidate = '#000000';
  }
  return normHex(candidate);
}

// primary, secondary required; tertiary may be null/'' -> returns {sf,ss,sh,bs}
function computeLayers(primary, secondary, tertiary) {
  const p = normHex(primary);
  const s2 = normHex(secondary);
  const t3 = tertiary ? normHex(tertiary) : null;
  return { sf: p, ss: s2, sh: s2, bs: badgeStrokeColour(p, s2, t3) };
}

module.exports = { computeLayers, badgeStrokeColour, normHex, isNearWhite, same };
