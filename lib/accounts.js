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
const store = require('./store');

const ITER = 210000, KEYLEN = 32, DIGEST = 'sha256';
const ACC_PREFIX = 'acct:', KEYIDX_PREFIX = 'keyidx:', INDEX_SET = 'acct:index';

function norm(email) { return String(email || '').trim().toLowerCase(); }
function newSalt() { return crypto.randomBytes(16).toString('hex'); }
function newKey() { return 'bf_live_' + crypto.randomBytes(18).toString('hex'); }
function newPassword() { return crypto.randomBytes(12).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 16); }
function makeHash(password, saltHex) { return crypto.pbkdf2Sync(String(password), Buffer.from(saltHex, 'hex'), ITER, KEYLEN, DIGEST).toString('hex'); }
function timingEqualHex(aHex, bHex) {
  const a = Buffer.from(aHex, 'hex'), b = Buffer.from(bHex, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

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

/* ---------------- runtime store (Upstash-backed) ---------------- */
// A single account record, safe to persist. Never expose salt/hash to clients.
function buildRecord(fields) {
  const email = norm(fields.email);
  const salt = fields.salt || newSalt();
  const password = fields.password || newPassword();
  const rec = {
    email: email,
    salt: salt,
    hash: fields.hash || makeHash(password, salt),
    iterations: ITER,
    key: fields.key || newKey(),
    label: fields.label || email,
    owner: fields.owner || email,
    plan: fields.plan || 'standard',
    active: fields.active !== false,
    source: 'store',
    created: fields.created || null
  };
  return { rec: rec, password: password };
}

// Fetch a single account (env first, then store).
async function getAsync(email) {
  const e = norm(email);
  const env = accounts().get(e);
  if (env) return Object.assign({ source: 'env' }, env);
  if (store.enabled()) { const r = await store.getJSON(ACC_PREFIX + e); if (r) { r.source = 'store'; return r; } }
  return null;
}

// Verify credentials against env or store; constant-ish time on miss.
async function verifyAsync(email, password) {
  const acc = await getAsync(email);
  const saltHex = acc && acc.salt ? acc.salt : newSalt();
  const iter = (acc && acc.iterations) || ITER;
  const computed = crypto.pbkdf2Sync(String(password || ''), Buffer.from(saltHex, 'hex'), iter, KEYLEN, DIGEST).toString('hex');
  if (!acc || acc.active === false || !acc.hash) return null;
  if (!timingEqualHex(computed, acc.hash)) return null;
  return acc;
}

// Resolve an API key to its account (store-backed keys).
async function getByKeyAsync(key) {
  if (!key || !store.enabled()) return null;
  try { const email = await store.cmd('GET', KEYIDX_PREFIX + String(key)); if (email) return getAsync(email); }
  catch (e) {}
  return null;
}

// List all accounts (env + store), without secrets.
async function listAsync() {
  const out = [];
  for (const a of accounts().values()) {
    out.push({ email: a.email, label: a.label, plan: a.plan, active: a.active !== false, key: a.key, owner: a.owner || a.email, source: 'env', created: null });
  }
  if (store.enabled()) {
    const emails = await store.smembers(INDEX_SET);
    for (const e of emails) {
      const r = await store.getJSON(ACC_PREFIX + e);
      if (r) out.push({ email: r.email, label: r.label, plan: r.plan, active: r.active !== false, key: r.key, owner: r.owner || r.email, source: 'store', created: r.created || null });
    }
  }
  return out;
}

// Create + persist a new account. Requires the store. Returns the record and
// the plaintext password (shown once).
async function createAsync(fields) {
  if (!store.enabled()) throw new Error('store_unavailable');
  const email = norm(fields.email);
  if (!email) throw new Error('email_required');
  if (accounts().has(email)) throw new Error('email_exists_env');
  const existing = await store.getJSON(ACC_PREFIX + email);
  if (existing) throw new Error('email_exists');
  const built = buildRecord(Object.assign({}, fields, { created: fields.created || nowStamp() }));
  await store.setJSON(ACC_PREFIX + email, built.rec);
  await store.cmd('SET', KEYIDX_PREFIX + built.rec.key, email);
  await store.sadd(INDEX_SET, email);
  return built;
}

// Update a store-backed account (plan/active/label and/or password).
async function updateAsync(email, patch) {
  if (!store.enabled()) throw new Error('store_unavailable');
  const e = norm(email);
  const r = await store.getJSON(ACC_PREFIX + e);
  if (!r) throw new Error('not_found');
  let newPass = null;
  if (patch.label != null) r.label = String(patch.label);
  if (patch.plan != null) r.plan = String(patch.plan);
  if (patch.active != null) r.active = !!patch.active;
  if (patch.password) { r.salt = newSalt(); r.hash = makeHash(patch.password, r.salt); newPass = patch.password; }
  else if (patch.resetPassword) { newPass = newPassword(); r.salt = newSalt(); r.hash = makeHash(newPass, r.salt); }
  await store.setJSON(ACC_PREFIX + e, r);
  return { rec: r, password: newPass };
}

// Delete a store-backed account.
async function deleteAsync(email) {
  if (!store.enabled()) throw new Error('store_unavailable');
  const e = norm(email);
  const r = await store.getJSON(ACC_PREFIX + e);
  if (!r) throw new Error('not_found');
  if (r.key) await store.del(KEYIDX_PREFIX + r.key);
  await store.del(ACC_PREFIX + e);
  await store.srem(INDEX_SET, e);
  return true;
}

// Timestamp helper (avoids Date in module scope for testability).
function nowStamp() { try { return new Date().toISOString(); } catch (e) { return null; } }

function _reset() { ACCOUNTS = null; }

module.exports = {
  accounts, hashPassword, verify, keysFromAccounts, _reset, ITER, KEYLEN, DIGEST,
  // runtime store
  getAsync, verifyAsync, getByKeyAsync, listAsync, createAsync, updateAsync, deleteAsync,
  newPassword, newKey, makeHash, newSalt
};
