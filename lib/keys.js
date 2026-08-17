/* Per-customer API key registry for the badges.football API.
   Zero dependencies. Keys are configured via environment variables so no
   database is required to issue or revoke them:

     FBA_KEYS_JSON   JSON object of { "<key>": { label, owner, plan, rpm,
                     daily, active } }. This is the primary, per-customer form.
     FBA_API_KEYS    Legacy comma-separated list of raw keys (each treated as
                     an active "coverage" key). Kept for backward compatibility.
     FBA_DISABLE_DEMO  when set, disables the public "demo" key.

   Each key resolves to a normalised record:
     { key, label, owner, plan, active, rpm, daily }
   where rpm = max requests/minute (0 = unlimited) and daily = max
   requests/day (0 = unlimited). Plans supply defaults; per-key overrides win. */

// One all-inclusive client plan for now (unlimited daily; a high per-minute
// burst cap to protect the service). Extra tiers can be added later.
// `demo` stays as the public, heavily-capped key for sales demos.
const PLANS = {
  demo:     { rpm: 300,  daily: 10000 },
  standard: { rpm: 3000, daily: 0 }
};

function planDefaults(plan) {
  return PLANS[plan] || PLANS.standard;
}

function normalise(key, partial) {
  const p = partial || {};
  const plan = PLANS[p.plan] ? p.plan : 'standard';
  const d = planDefaults(plan);
  return {
    key: key,
    label: p.label || p.name || 'API key',
    owner: p.owner || p.label || key.slice(0, 12),
    email: p.email || null,
    plan: plan,
    active: p.active !== false,
    rpm: Number.isFinite(p.rpm) ? p.rpm : d.rpm,
    daily: Number.isFinite(p.daily) ? p.daily : d.daily
  };
}

// Build the registry once per warm instance.
let REGISTRY = null;
function registry() {
  if (REGISTRY) return REGISTRY;
  const map = new Map();

  // 1) per-customer keys (JSON)
  if (process.env.FBA_KEYS_JSON) {
    try {
      const obj = JSON.parse(process.env.FBA_KEYS_JSON);
      for (const k of Object.keys(obj)) map.set(k, normalise(k, obj[k]));
    } catch (e) { /* ignore malformed config */ }
  }

  // 1b) keys provisioned via client accounts (email/password login)
  try {
    const acctKeys = require('./accounts').keysFromAccounts();
    for (const k of Object.keys(acctKeys)) if (!map.has(k)) map.set(k, normalise(k, acctKeys[k]));
  } catch (e) { /* accounts optional */ }

  // 2) legacy plain list
  (process.env.FBA_API_KEYS || '').split(',').map(s => s.trim()).filter(Boolean)
    .forEach(k => { if (!map.has(k)) map.set(k, normalise(k, { label: 'Legacy key', plan: 'coverage' })); });

  // 3) public demo key
  if (!process.env.FBA_DISABLE_DEMO && !map.has('demo')) {
    map.set('demo', normalise('demo', { label: 'Public demo', owner: 'demo', plan: 'demo' }));
  }

  REGISTRY = map;
  return map;
}

function lookup(keyStr) {
  if (!keyStr) return null;
  return registry().get(String(keyStr)) || null;
}

// Async lookup: env/account-config registry first, then the runtime store
// (Upstash-backed accounts created via the admin UI).
async function lookupAsync(keyStr) {
  if (!keyStr) return null;
  const hit = lookup(keyStr);
  if (hit) return hit;
  try {
    const acc = await require('./accounts').getByKeyAsync(String(keyStr));
    if (acc && acc.active !== false) {
      return normalise(acc.key, { label: acc.label, owner: acc.owner || acc.email, plan: acc.plan, active: acc.active !== false, rpm: acc.rpm, daily: acc.daily, email: acc.email });
    }
  } catch (e) { /* store optional */ }
  return null;
}

function maskKey(k) {
  const s = String(k || '');
  if (s.length <= 12) return s.slice(0, 2) + '…' + s.slice(-2);
  return s.slice(0, 8) + '…' + s.slice(-4);
}

// For tests: allow re-reading env after mutation.
function _reset() { REGISTRY = null; }

module.exports = { PLANS, registry, lookup, lookupAsync, maskKey, normalise, _reset };
