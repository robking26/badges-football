/* Key-scoped rate limiting + usage tracking for the badges.football API.
   Zero dependencies. Two backends, selected automatically:

     • Upstash Redis (REST) — used when UPSTASH_REDIS_REST_URL and
       UPSTASH_REDIS_REST_TOKEN are set. Global across all serverless
       instances. No npm package required (plain fetch to the REST API).
     • In-memory — best-effort fallback per warm instance when Upstash is not
       configured. Correct for a single instance; approximate under scale-out.

   Limits come from the key record: rpm (per-minute) and daily (per-day);
   0 means unlimited. The per-day counter doubles as the usage meter. */

const hasUpstash = () => !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
const backendName = () => (hasUpstash() ? 'upstash' : 'memory');

// Retain daily usage counters ~35 days so the admin can show a rolling history.
const DAY_TTL_S = 35 * 86400;
const DAY_TTL_MS = DAY_TTL_S * 1000;

function dayStamp(now) {
  const d = new Date(now);
  return d.getUTCFullYear() + ('0' + (d.getUTCMonth() + 1)).slice(-2) + ('0' + d.getUTCDate()).slice(-2);
}

/* ---------- Upstash REST ---------- */
async function redis(commands) {
  const url = process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/, '') + '/pipeline';
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.UPSTASH_REDIS_REST_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands)
  });
  if (!r.ok) throw new Error('upstash ' + r.status);
  const arr = await r.json();               // [{result:..}, ...]
  return arr.map(x => (x && 'result' in x ? x.result : null));
}

async function upstashIncr(key, ttl) {
  const [count] = await redis([['INCR', key]]);
  if (count === 1) { try { await redis([['EXPIRE', key, ttl]]); } catch (e) {} }
  return count;
}
async function upstashGet(key) {
  try { const [v] = await redis([['GET', key]]); return v == null ? 0 : parseInt(v, 10) || 0; }
  catch (e) { return 0; }
}

/* ---------- in-memory ---------- */
const MEM = new Map(); // key -> { count, expires }
function memIncr(key, ttlMs, now) {
  const cur = MEM.get(key);
  if (!cur || cur.expires <= now) { MEM.set(key, { count: 1, expires: now + ttlMs }); return 1; }
  cur.count += 1; return cur.count;
}
function memGet(key, now) {
  const cur = MEM.get(key);
  if (!cur || cur.expires <= now) return 0;
  return cur.count;
}
// opportunistic cleanup so the map can't grow unbounded
function memSweep(now) {
  if (MEM.size < 5000) return;
  for (const [k, v] of MEM) if (v.expires <= now) MEM.delete(k);
}

/* ---------- public API ---------- */
// Consume one request. Returns:
//   { ok, scope, limit, remaining, reset, retryAfter, backend }
async function consume(record, now) {
  now = now || Date.now();
  const owner = record.owner || record.key;
  const minWin = Math.floor(now / 60000);
  const minKey = 'rl:min:' + owner + ':' + minWin;
  const dayKey = 'rl:day:' + owner + ':' + dayStamp(now);
  const minReset = (minWin + 1) * 60000;
  const dayReset = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);

  let minCount = 1, dayCount = 1;
  try {
    if (hasUpstash()) {
      minCount = await upstashIncr(minKey, 60);
      dayCount = await upstashIncr(dayKey, DAY_TTL_S);
    } else {
      memSweep(now);
      minCount = memIncr(minKey, 60000, now);
      dayCount = memIncr(dayKey, DAY_TTL_MS, now);
    }
  } catch (e) {
    // fail-open: never take the API down because the limiter is unavailable
    return { ok: true, scope: 'none', limit: 0, remaining: 0, reset: minReset, retryAfter: 0, backend: backendName(), degraded: true };
  }

  // per-minute
  if (record.rpm > 0 && minCount > record.rpm) {
    return { ok: false, scope: 'minute', limit: record.rpm, remaining: 0, reset: minReset,
      retryAfter: Math.max(1, Math.ceil((minReset - now) / 1000)), backend: backendName() };
  }
  // per-day
  if (record.daily > 0 && dayCount > record.daily) {
    return { ok: false, scope: 'day', limit: record.daily, remaining: 0, reset: dayReset,
      retryAfter: Math.max(1, Math.ceil((dayReset - now) / 1000)), backend: backendName() };
  }

  const minRemaining = record.rpm > 0 ? Math.max(0, record.rpm - minCount) : -1;
  const dayRemaining = record.daily > 0 ? Math.max(0, record.daily - dayCount) : -1;
  return {
    ok: true,
    scope: 'minute',
    limit: record.rpm > 0 ? record.rpm : 0,
    remaining: minRemaining,
    reset: minReset,
    day: { used: dayCount, limit: record.daily, remaining: dayRemaining, reset: dayReset },
    retryAfter: 0,
    backend: backendName()
  };
}

// Read today's usage without consuming.
async function usage(record, now) {
  now = now || Date.now();
  const owner = record.owner || record.key;
  const dayKey = 'rl:day:' + owner + ':' + dayStamp(now);
  const used = hasUpstash() ? await upstashGet(dayKey) : memGet(dayKey, now);
  const dayReset = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 1);
  return {
    used: used,
    daily_limit: record.daily,
    remaining: record.daily > 0 ? Math.max(0, record.daily - used) : -1,
    reset: dayReset,
    backend: backendName()
  };
}

/* ---------- per-provider usage (for the admin breakdown) ---------- */
const MEMSET = new Map(); // owner -> Set(providers) in memory mode

// Count one provider-keyed request for an owner (fire-and-forget-ish).
async function bumpProvider(owner, provider, now) {
  if (!owner || !provider) return;
  now = now || Date.now();
  const key = 'up:' + owner + ':' + provider + ':' + dayStamp(now);
  try {
    if (hasUpstash()) {
      await upstashIncr(key, DAY_TTL_S);
      await redis([['SADD', 'upidx:' + owner, provider]]);
    } else {
      memIncr(key, DAY_TTL_MS, now);
      const s = MEMSET.get(owner) || new Set(); s.add(provider); MEMSET.set(owner, s);
    }
  } catch (e) { /* metering must never break a request */ }
}

// Per-provider request totals for one owner over the last `days` days.
async function providerBreakdown(owner, days, now) {
  if (!owner) return [];
  now = now || Date.now();
  days = Math.max(1, Math.min(90, days || 7));
  let provs = [];
  if (hasUpstash()) { try { const r = await redis([['SMEMBERS', 'upidx:' + owner]]); provs = Array.isArray(r[0]) ? r[0] : []; } catch (e) {} }
  else { provs = Array.from(MEMSET.get(owner) || []); }
  if (!provs.length) return [];

  const allKeys = [], planp = [];
  for (const p of provs) {
    const keys = [];
    for (let i = days - 1; i >= 0; i--) { const k = 'up:' + owner + ':' + p + ':' + dayStamp(now - i * 86400000); keys.push(k); allKeys.push(k); }
    planp.push({ provider: p, keys: keys });
  }
  const values = {};
  if (hasUpstash()) { try { const res = await redis([['MGET'].concat(allKeys)]); const arr = res[0] || []; allKeys.forEach((k, i) => { values[k] = parseInt(arr[i], 10) || 0; }); } catch (e) {} }
  else { allKeys.forEach(k => { values[k] = memGet(k, now); }); }
  return planp.map(p => ({ provider: p.provider, requests: p.keys.reduce((s, k) => s + (values[k] || 0), 0) }))
    .sort((a, b) => b.requests - a.requests);
}

// Daily usage series for many owners over the last `days` days (UTC), in one
// round-trip. Returns { [owner]: { series:[{date,used}], total, today } }.
async function usageSeriesMany(owners, days, now) {
  now = now || Date.now();
  days = Math.max(1, Math.min(90, days || 7));
  const plan = [], allKeys = [];
  for (const owner of owners) {
    const entries = [];
    for (let i = days - 1; i >= 0; i--) {
      const ds = dayStamp(now - i * 86400000);
      const key = 'rl:day:' + owner + ':' + ds;
      entries.push({ date: ds, key: key });
      allKeys.push(key);
    }
    plan.push({ owner: owner, entries: entries });
  }

  const values = {};
  if (allKeys.length) {
    if (hasUpstash()) {
      try { const res = await redis([['MGET'].concat(allKeys)]); const arr = res[0] || []; allKeys.forEach((k, i) => { values[k] = parseInt(arr[i], 10) || 0; }); }
      catch (e) { /* leave zeros */ }
    } else {
      allKeys.forEach(k => { values[k] = memGet(k, now); });
    }
  }

  const out = {};
  for (const p of plan) {
    const series = p.entries.map(e => ({ date: e.date, used: values[e.key] || 0 }));
    const total = series.reduce((s, x) => s + x.used, 0);
    out[p.owner] = { series: series, total: total, today: series.length ? series[series.length - 1].used : 0 };
  }
  return out;
}

module.exports = { consume, usage, usageSeriesMany, bumpProvider, providerBreakdown, backendName, _mem: MEM };
