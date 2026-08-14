/* Shared helpers for the Footy Badge API (Vercel serverless functions).
   Zero dependencies — loads the club dataset and renders crest SVGs. */

const CLUBS = require('../clubs-api.json');

function slugify(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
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
    + '<path d="M4 2.25H14C14.9665 2.25 15.75 3.0335 15.75 4V9C15.75 12.7279 12.7279 15.75 9 15.75C5.27208 15.75 2.25 12.7279 2.25 9V4C2.25 3.0335 3.0335 2.25 4 2.25Z" fill="' + c.sf + '" stroke="' + c.ss + '" stroke-width="1.5"/>'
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

function allowedKeys() {
  const env = (process.env.FBA_API_KEYS || '').split(',').map(s => s.trim()).filter(Boolean);
  const keys = new Set(env);
  if (!process.env.FBA_DISABLE_DEMO) keys.add('demo');   // public demo key unless disabled
  return keys;
}

function getKey(req) {
  const h = req.headers['authorization'];
  if (h && /^bearer\s+/i.test(h)) return h.replace(/^bearer\s+/i, '').trim();
  if (req.headers['x-api-key']) return String(req.headers['x-api-key']).trim();
  if (req.query && req.query.key) return String(req.query.key).trim();
  return null;
}

// Returns the key if valid; otherwise writes a 401 and returns null.
function requireKey(req, res) {
  const key = getKey(req);
  if (!key || !allowedKeys().has(key)) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(401).json({
      error: 'unauthorized',
      message: 'Provide a valid API key via ?key=, the x-api-key header, or Authorization: Bearer <key>.',
      demo_key: process.env.FBA_DISABLE_DEMO ? undefined : 'demo'
    });
    return null;
  }
  return key;
}

module.exports = { CLUBS, BY_SLUG, slugify, badgeSVG, baseUrl, cors, getKey, requireKey, allowedKeys };
