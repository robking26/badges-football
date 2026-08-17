/* Minimal Upstash Redis (REST) client — the writable persistence layer for
   runtime-managed client accounts. Zero dependencies (plain fetch). When
   Upstash isn't configured, enabled() is false and callers fall back to the
   read-only env-var config. */

// Accept either the Upstash naming (UPSTASH_REDIS_REST_*) or the KV_* names
// Vercel's Upstash marketplace integration injects.
function restUrl() { return process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || ''; }
function restToken() { return process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || ''; }

function enabled() {
  return !!(restUrl() && restToken());
}

async function cmd() {
  const args = Array.prototype.slice.call(arguments);
  const url = restUrl().replace(/\/$/, '');
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + restToken(), 'Content-Type': 'application/json' },
    body: JSON.stringify(args)
  });
  if (!r.ok) throw new Error('upstash ' + r.status);
  const j = await r.json();
  return j.result;
}

async function getJSON(key) {
  const v = await cmd('GET', key);
  if (v == null) return null;
  try { return JSON.parse(v); } catch (e) { return null; }
}
async function setJSON(key, obj) { return cmd('SET', key, JSON.stringify(obj)); }
async function del(key) { return cmd('DEL', key); }
async function sadd(key, member) { return cmd('SADD', key, member); }
async function srem(key, member) { return cmd('SREM', key, member); }
async function smembers(key) { const v = await cmd('SMEMBERS', key); return Array.isArray(v) ? v : []; }
async function sismember(key, member) { const v = await cmd('SISMEMBER', key, member); return v ? 1 : 0; }

// Hash helpers (used for per-account provider mappings).
async function hset(key, obj) {
  const fields = Object.keys(obj);
  for (let i = 0; i < fields.length; i += 1000) {
    const chunk = fields.slice(i, i + 1000);
    const args = ['HSET', key];
    chunk.forEach(f => { args.push(f, String(obj[f])); });
    await cmd.apply(null, args);
  }
  return fields.length;
}
async function hget(key, field) { return cmd('HGET', key, field); }
async function hlen(key) { const v = await cmd('HLEN', key); return parseInt(v, 10) || 0; }

// Set only if absent (returns true if newly set). Used for once-per-period guards.
async function setNX(key, ttl) { const v = await cmd('SET', key, '1', 'NX', 'EX', ttl); return v === 'OK'; }

module.exports = { enabled, cmd, getJSON, setJSON, del, sadd, srem, smembers, sismember, hset, hget, hlen, setNX, restUrl, restToken };
