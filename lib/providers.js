/* Canonical team identity + data-provider ID mapping for the Badges API.
   Zero dependencies. Builds a canonical team record for every club and
   resolves external sports-data provider team IDs to that record.

   The mapping store (../provider-mappings.json) holds provider metadata and
   { provider -> { providerTeamId -> badges_id } } tables. It is extensible to
   any provider without code or schema changes: add a provider entry and a
   mapping table. Provider names are for interoperability only and imply no
   affiliation; seeded IDs are placeholders. */

const { CLUBS, slugify, badgeSVG } = require('./badges');
const store = require('./store');

let STORE = { note: '', providers: [], mappings: {} };
try { STORE = require('../provider-mappings.json'); } catch (e) { /* optional */ }

// ---- canonical ids: unique, human-readable, stable per dataset order ----
// badges_id === base slug when unique; collisions get a numeric suffix.
const BY_ID = {};        // badges_id -> club
const ID_OF = new Map(); // club object -> badges_id
(function build() {
  const used = Object.create(null);
  for (let i = 0; i < CLUBS.length; i++) {
    const base = slugify(CLUBS[i].s);
    let id = base, n = 1;
    while (used[id]) { n++; id = base + '-' + n; }
    used[id] = true;
    BY_ID[id] = CLUBS[i];
    ID_OF.set(CLUBS[i], id);
  }
})();

function idOf(club) { return ID_OF.get(club) || slugify(club.s); }

// ---- provider mapping lookups ----
function providers() {
  return (STORE.providers || []).map(p => ({
    id: p.id, name: p.name, status: p.status || 'example', description: p.description || ''
  }));
}
function hasProvider(id) {
  const p = String(id || '').toLowerCase();
  return !!(STORE.mappings && STORE.mappings[p]) || (STORE.providers || []).some(x => x.id === p);
}
// provider + external team id -> club (or null)
function resolveProvider(provider, teamId) {
  const p = String(provider || '').toLowerCase();
  const table = STORE.mappings && STORE.mappings[p];
  if (!table) return null;
  const id = table[String(teamId)];
  if (!id) return null;
  return BY_ID[id] || null;
}
// all known provider mappings for a club: { opta: "…", sportradar: "…" }
function providerIdsFor(club) {
  const id = idOf(club), out = {};
  const maps = STORE.mappings || {};
  for (const p of Object.keys(maps)) {
    for (const extId of Object.keys(maps[p])) {
      if (maps[p][extId] === id) { out[p] = extId; break; }
    }
  }
  return out;
}

// ---- canonical team record (the shape the API returns) ----
function teamRecord(club, base) {
  const id = idOf(club);
  const slug = slugify(club.s);
  const rec = {
    badges_id: id,
    name: club.s,
    slug: slug,
    country: club.c,
    league: club.lg,
    colours: { primary: club.sf, secondary: club.ss, shimmer: club.sh, stroke: club.bs },
    providers: providerIdsFor(club),
    assets: {
      svg: base + '/v1/badge/' + slug + '.svg',
      png: base + '/v1/badge/' + slug + '.png'
    }
  };
  rec.sizes = [16, 24, 32, 64].reduce((o, s) => {
    o[s] = base + '/v1/badge/' + slug + '.svg?size=' + s; return o;
  }, {});
  return rec;
}

// Resolve a single team from query params. Returns
// { club } on success, or { error, message } describing the failure.
// Accepts: provider + team_id | badges_id | slug.
const { BY_SLUG } = require('./badges');
function resolveOne(q) {
  q = q || {};
  const provider = q.provider != null ? String(q.provider) : '';
  const teamId = q.team_id != null ? String(q.team_id) : '';
  const badgesId = q.badges_id != null ? String(q.badges_id) : '';
  let slug = q.slug != null ? String(q.slug) : '';
  slug = slug.replace(/\.(svg|png|json)$/i, '');

  if (provider || teamId) {
    if (!provider || !teamId) {
      return { error: 'bad_request', message: 'Provide both provider and team_id together.' };
    }
    if (!hasProvider(provider)) {
      return { error: 'unknown_provider', message: 'Unknown provider "' + provider + '". See /v1/providers.' };
    }
    const club = resolveProvider(provider, teamId);
    if (!club) return { error: 'not_found', message: 'No team mapped for provider "' + provider + '" team_id "' + teamId + '".' };
    return { club: club, matched: { by: 'provider', provider: provider, team_id: teamId } };
  }
  if (badgesId) {
    const club = BY_ID[badgesId];
    if (!club) return { error: 'not_found', message: 'No team with badges_id "' + badgesId + '".' };
    return { club: club, matched: { by: 'badges_id', badges_id: badgesId } };
  }
  if (slug) {
    const club = BY_SLUG[slug];
    if (!club) return { error: 'not_found', message: 'No team with slug "' + slug + '".' };
    return { club: club, matched: { by: 'slug', slug: slug } };
  }
  return { error: 'bad_request', message: 'Provide provider+team_id, badges_id, or slug.' };
}

/* ---------- per-account (self-service) provider mappings ---------- */
// Stored in Upstash: hash pmap:<owner>:<provider> {providerTeamId: badges_id},
// and set pmap:providers:<owner> of that owner's linked providers.
const PMAP = (owner, provider) => 'pmap:' + owner + ':' + provider;
const PIDX = (owner) => 'pmap:providers:' + owner;

async function resolveProviderForOwner(owner, provider, teamId) {
  if (!owner || !store.enabled()) return null;
  try { const id = await store.hget(PMAP(owner, String(provider).toLowerCase()), String(teamId)); if (id) return BY_ID[id] || null; }
  catch (e) {}
  return null;
}
async function ownerHasProvider(owner, provider) {
  if (!owner || !store.enabled()) return false;
  try { return (await store.sismember(PIDX(owner), String(provider).toLowerCase())) === 1; } catch (e) { return false; }
}
// Account mapping wins; falls back to the global (operator-curated) mapping.
async function resolveProviderAny(owner, provider, teamId) {
  const c = await resolveProviderForOwner(owner, provider, teamId);
  if (c) return c;
  return resolveProvider(provider, teamId);
}
async function listOwnerProviders(owner) {
  if (!owner || !store.enabled()) return [];
  const provs = await store.smembers(PIDX(owner));
  const out = [];
  for (const p of provs) { out.push({ provider: p, teams: await store.hlen(PMAP(owner, p)) }); }
  return out;
}
async function storeOwnerMappings(owner, provider, mapObj) {
  const p = String(provider).toLowerCase();
  const n = await store.hset(PMAP(owner, p), mapObj);
  await store.sadd(PIDX(owner), p);
  return n;
}
async function clearOwnerProvider(owner, provider) {
  const p = String(provider).toLowerCase();
  await store.del(PMAP(owner, p));
  await store.srem(PIDX(owner), p);
  return true;
}

// Async resolver that consults the caller's per-account mappings first, then
// the global mapping, then falls back to badges_id / slug.
async function resolveOneAsync(q, owner) {
  q = q || {};
  const provider = q.provider != null ? String(q.provider) : '';
  const teamId = q.team_id != null ? String(q.team_id) : '';
  if (provider || teamId) {
    if (!provider || !teamId) return { error: 'bad_request', message: 'Provide both provider and team_id together.' };
    const acctHas = await ownerHasProvider(owner, provider);
    if (!hasProvider(provider) && !acctHas) {
      return { error: 'unknown_provider', message: 'Unknown provider "' + provider + '". See /v1/providers, or link it via /v1/mappings/import.' };
    }
    const club = await resolveProviderAny(owner, provider, teamId);
    if (!club) return { error: 'not_found', message: 'No team mapped for provider "' + provider + '" team_id "' + teamId + '".' };
    return { club: club, matched: { by: 'provider', provider: provider, team_id: teamId, scope: acctHas ? 'account' : 'global' } };
  }
  return resolveOne(q);
}

module.exports = {
  STORE, BY_ID, idOf, providers, hasProvider,
  resolveProvider, providerIdsFor, teamRecord, badgeSVG, resolveOne,
  // per-account provider mappings
  resolveProviderForOwner, ownerHasProvider, resolveProviderAny, resolveOneAsync,
  listOwnerProviders, storeOwnerMappings, clearOwnerProvider
};
