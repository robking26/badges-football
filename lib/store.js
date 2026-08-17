/* Minimal Upstash Redis (REST) client — the writable persistence layer for
   runtime-managed client accounts. Zero dependencies (plain fetch). When
   Upstash isn't configured, enabled() is false and callers fall back to the
   read-only env-var config. */

function enabled() {
  return !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
}

async function cmd() {
  const args = Array.prototype.slice.call(arguments);
  const url = process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/, '');
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.UPSTASH_REDIS_REST_TOKEN, 'Content-Type': 'application/json' },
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

module.exports = { enabled, cmd, getJSON, setJSON, del, sadd, srem, smembers };
