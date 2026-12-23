/* Shared helpers for the Footy Badge API (Vercel serverless functions).
   Zero dependencies — loads the club dataset and renders crest SVGs. */

const CLUBS = require('../clubs-api.json');

// Letters that NFD can't decompose (\u00f8, \u00df, \u00e6, ...) must be transliterated first,
// or slugify would drop them (Bod\u00f8 -> "bod", K\u00f8benhavn -> "k-benhavn").
const TRANSLIT = { '\u00f8': 'o', '\u00e6': 'ae', '\u00e5': 'a', '\u00df': 'ss', '\u0153': 'oe', '\u00f0': 'd', '\u00fe': 'th', '\u0142': 'l', '\u0111': 'd', '\u0131': 'i', '\u0127': 'h', '\u0138': 'k' };
function slugify(s) {
  return String(s).toLowerCase().replace(/[\u00f8\u00e6\u00e5\u00df\u0153\u00f0\u00fe\u0142\u0111\u0131\u0127\u0138]/g, c => TRANSLIT[c] || c)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'club';
}

// slug -> club (first wins on collisions)
const BY_SLUG = {};
for (let i = 0; i < CLUBS.length; i++) {
  const sl = slugify(CLUBS[i].s);
  if (!(sl in BY_SLUG)) BY_SLUG[sl] = CLUBS[i];
}

function xml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function badgeSVG(c, size) {
  const s = size || 128;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s + '" viewBox="0 0 18 18" fill="none" role="img" aria-label="' + xml(c.s) + ' crest">'
    + '<title>' + xml(c.s) + '</title>'
    + '<path d="M4 0.75H14C15.7949 0.75 17.25 2.20507 17.25 4V9C17.25 13.5563 13.5563 17.25 9 17.25C4.44365 17.25 0.75 13.5563 0.75 9V4C0.75 2.20507 2.20507 0.75 4 0.75Z" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1.5"/><path d="M4 2.25H14C14.9665 2.25 15.75 3.0335 15.75 4V9C15.75 12.7279 12.7279 15.75 9 15.75C5.27208 15.75 2.25 12.7279 2.25 9V4C2.25 3.0335 3.0335 2.25 4 2.25Z" fill="' + c.sf + '" stroke="' + c.ss + '" stroke-width="1.5"/>'
    + '<path d="M4 0.75H14C15.7949 0.75 17.25 2.20507 17.25 4V9C17.25 13.5563 13.5563 17.25 9 17.25C4.44365 17.25 0.75 13.5563 0.75 9V4C0.75 2.20507 2.20507 0.75 4 0.75Z" stroke="url(#g)" stroke-width="1.5"/>'
    + '<path d="M9 1.5H14C15.3807 1.5 16.5 2.61929 16.5 4V9C16.5 13.1421 13.1421 16.5 9 16.5V16.5V1.5Z" fill="' + c.sh + '" fill-opacity="0.2"/>'
    + '<defs><linearGradient id="g" x1="0" y1="18" x2="18" y2="0" gradientUnits="userSpaceOnUse">'
    + '<stop offset="0.504635" stop-color="' + c.bs + '" stop-opacity="0.5"/>'
    + '<stop offset="1" stop-color="' + c.bs + '" stop-opacity="0.2"/></linearGradient></defs></svg>';
}

function baseUrl(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return proto + '://' + req.headers['host'];
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization,x-api-key,Content-Type');
}

const { lookup, lookupAsync, maskKey } = require('./keys');
const ratelimit = require('./ratelimit');

function getKey(req) {
  const h = req.headers['authorization'];
  if (h && /^bearer\s+/i.test(h)) return h.replace(/^bearer\s+/i, '').trim();
  if (req.headers['x-api-key']) return String(req.headers['x-api-key']).trim();
  if (req.query && req.query.key) return String(req.query.key).trim();
  return null;
}

function unauthorized(res) {
  res.setHeader('WWW-Authenticate', 'Bearer');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(401).json({
    error: 'unauthorized',
    message: 'Provide a valid API key via ?key=, the x-api-key header, or Authorization: Bearer <key>.',
    demo_key: process.env.FBA_DISABLE_DEMO ? undefined : 'demo'
  });
  return null;
}

// Async: validates the key, enforces per-key rate limits, records usage and
// sets RateLimit headers. On success returns the key record and attaches it to
// req.apiKey; on failure writes 401/429 and returns null.
async function authorize(req, res) {
  const keyStr = getKey(req);
  const rec = await lookupAsync(keyStr);
  if (!rec || rec.active === false) return unauthorized(res);

  const rl = await ratelimit.consume(rec);

  if (rl.limit > 0) res.setHeader('X-RateLimit-Limit', String(rl.limit));
  if (rl.remaining >= 0) res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
  if (rl.reset) res.setHeader('X-RateLimit-Reset', String(Math.floor(rl.reset / 1000)));

  if (!rl.ok) {
    if (rl.retryAfter) res.setHeader('Retry-After', String(rl.retryAfter));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(429).json({
      error: 'rate_limited',
      message: 'Rate limit exceeded (' + rl.scope + '). Retry after ' + rl.retryAfter + 's.',
      scope: rl.scope, limit: rl.limit, retry_after: rl.retryAfter
    });
    return null;
  }

  req.apiKey = rec;
  req.rateLimit = rl;
  // structured usage line — captured by Vercel logs even without a store
  try {
    console.log(JSON.stringify({
      t: 'api_usage', owner: rec.owner, plan: rec.plan, key: maskKey(rec.key),
      path: (req.url || '').split('?')[0], backend: rl.backend,
      day_used: rl.day && rl.day.used
    }));
  } catch (e) {}
  // quota alerts (fires only on the exact request that crosses a threshold)
  if (rec.daily > 0 && rl.day && rl.day.used) {
    try { await require('./alerts').maybeAlertQuota(rec, rl.day.used); } catch (e) {}
  }
  return rec;
}

// Back-compat sync wrapper (no rate limiting). Prefer authorize().
function requireKey(req, res) {
  const rec = lookup(getKey(req));
  if (!rec || rec.active === false) return unauthorized(res);
  req.apiKey = rec;
  return rec.key;
}

module.exports = { CLUBS, BY_SLUG, slugify, badgeSVG, baseUrl, cors, getKey, authorize, requireKey };
