/* Admin authentication for the account-management UI.
   Zero dependencies (Node crypto). The admin logs in with a password
   (FBA_ADMIN_PASSWORD); on success we issue a short-lived HMAC-signed session
   token that admin endpoints verify — so the password isn't sent on every
   request and sessions expire. */

const crypto = require('crypto');

const TTL_MS = 8 * 3600 * 1000; // 8h

function configured() { return !!process.env.FBA_ADMIN_PASSWORD; }
function secret() { return process.env.FBA_ADMIN_SECRET || process.env.FBA_ADMIN_PASSWORD || 'insecure-dev-secret'; }

function verifyPassword(pw) {
  const expected = process.env.FBA_ADMIN_PASSWORD || '';
  if (!expected) return false;
  const a = Buffer.from(String(pw || ''));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sign(payloadB64) {
  return crypto.createHmac('sha256', secret()).update(payloadB64).digest('base64url');
}

function issueToken(ttlMs) {
  const exp = Date.now() + (ttlMs || TTL_MS);
  const payload = Buffer.from(JSON.stringify({ exp: exp })).toString('base64url');
  return payload + '.' + sign(payload);
}

function verifyToken(token) {
  if (!token) return false;
  const parts = String(token).split('.');
  if (parts.length !== 2) return false;
  const expectSig = sign(parts[0]);
  const a = Buffer.from(parts[1]); const b = Buffer.from(expectSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { const { exp } = JSON.parse(Buffer.from(parts[0], 'base64url').toString()); return exp > Date.now(); }
  catch (e) { return false; }
}

function getToken(req) {
  const h = req.headers['authorization'];
  if (h && /^bearer\s+/i.test(h)) return h.replace(/^bearer\s+/i, '').trim();
  if (req.headers['x-admin-token']) return String(req.headers['x-admin-token']).trim();
  return null;
}

// Writes 401 and returns false if the request lacks a valid admin session.
function requireAdmin(req, res) {
  if (!verifyToken(getToken(req))) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(401).json({ error: 'unauthorized', message: 'Admin session required.' });
    return false;
  }
  return true;
}

module.exports = { configured, verifyPassword, issueToken, verifyToken, getToken, requireAdmin, TTL_MS };
