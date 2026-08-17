/* Client accounts for badges.football (library + Figma plugin login).
   Zero external dependencies — uses Node's built-in crypto (pbkdf2) for
   password hashing. Accounts are configured via an environment variable so no
   database is required:

     FBA_ACCOUNTS_JSON  JSON object of
       { "<email>": { salt, hash, iterations?, key, label, plan, active } }

   Each account carries the API key assigned to that client, so creating an
   account also provisions their key (lib/keys.js merges these in). Mint
   accounts with scripts/gen-account.js. */

const crypto = require('crypto');

const ITER = 210000, KEYLEN = 32, DIGEST = 'sha256';

let ACCOUNTS = null;
function accounts() {
  if (ACCOUNTS) return ACCOUNTS;
  const map = new Map();
  if (process.env.FBA_ACCOUNTS_JSON) {
    try {
      const o = JSON.parse(process.env.FBA_ACCOUNTS_JSON);
      for (const email of Object.keys(o)) {
        const e = String(email).trim().toLowerCase();
        map.set(e, Object.assign({ email: e }, o[email]));
      }
    } catch (e) { /* ignore malformed config */ }
  }
  ACCOUNTS = map;
  return map;
}

function hashPassword(password, saltHex, iterations) {
  return crypto.pbkdf2Sync(String(password), Buffer.from(saltHex, 'hex'), iterations || ITER, KEYLEN, DIGEST).toString('hex');
}

// Verify email + password. Returns the account record on success, else null.
// Runs a pbkdf2 even for unknown emails to avoid a timing oracle.
function verify(email, password) {
  const acc = accounts().get(String(email || '').trim().toLowerCase());
  const saltHex = acc && acc.salt ? acc.salt : crypto.randomBytes(16).toString('hex');
  const iter = (acc && acc.iterations) || ITER;
  const computed = hashPassword(password || '', saltHex, iter);
  if (!acc || acc.active === false || !acc.hash) return null;
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(acc.hash, 'hex');
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;
  return acc;
}

// The API keys implied by accounts, for merging into the key registry.
function keysFromAccounts() {
  const out = {};
  for (const acc of accounts().values()) {
    if (!acc.key) continue;
    out[acc.key] = {
      label: acc.label || acc.email,
      owner: acc.owner || acc.email,
      plan: acc.plan,
      active: acc.active !== false,
      rpm: acc.rpm,
      daily: acc.daily,
      email: acc.email
    };
  }
  return out;
}

function _reset() { ACCOUNTS = null; }

module.exports = { accounts, hashPassword, verify, keysFromAccounts, _reset, ITER, KEYLEN, DIGEST };
