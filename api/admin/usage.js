/* GET /api/admin/usage  (also /v1/admin/usage) — per-client usage analytics.
   Requires an admin session. Returns each account's daily request counts over
   the last `days` days (default 7, max 30), today's total, the period total,
   and remaining quota today. Same-origin only. Query: days= */
const admin = require('../../lib/admin');
const accounts = require('../../lib/accounts');
const ratelimit = require('../../lib/ratelimit');
const providersLib = require('../../lib/providers');
const { PLANS } = require('../../lib/keys');

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  if (!admin.configured()) { res.status(503).json({ error: 'admin_not_configured', message: 'Set FBA_ADMIN_PASSWORD to enable admin.' }); return; }
  if (!admin.requireAdmin(req, res)) return;

  let days = parseInt(req.query && req.query.days, 10);
  if (!days || days < 1) days = 7;
  if (days > 30) days = 30;

  // On-demand per-provider breakdown for one account.
  const ownerQ = req.query && req.query.owner ? String(req.query.owner) : '';
  if (ownerQ) {
    const [byProvider, linked] = await Promise.all([
      ratelimit.providerBreakdown(ownerQ, days),
      providersLib.listOwnerProviders(ownerQ)
    ]);
    const teamsByProvider = {};
    linked.forEach(l => { teamsByProvider[l.provider] = l.teams; });
    const seen = {};
    const rows = byProvider.map(p => { seen[p.provider] = 1; return { provider: p.provider, requests: p.requests, teams_linked: teamsByProvider[p.provider] || 0 }; });
    // include linked providers that had no requests in the window
    linked.forEach(l => { if (!seen[l.provider]) rows.push({ provider: l.provider, requests: 0, teams_linked: l.teams }); });
    res.status(200).json({ owner: ownerQ, days: days, backend: ratelimit.backendName(), providers: rows });
    return;
  }

  const list = await accounts.listAsync();
  const owners = list.map(a => a.owner || a.email);
  const series = await ratelimit.usageSeriesMany(owners, days);

  const out = list.map(a => {
    const owner = a.owner || a.email;
    const u = series[owner] || { series: [], total: 0, today: 0 };
    const plan = PLANS[a.plan] ? a.plan : 'coverage';
    const dailyLimit = PLANS[plan].daily; // plan default (0 = unlimited)
    return {
      email: a.email,
      owner: owner,
      label: a.label,
      plan: a.plan,
      active: a.active,
      source: a.source,
      daily_limit: dailyLimit,
      today: u.today,
      total: u.total,
      avg: Math.round(u.total / days),
      remaining_today: dailyLimit > 0 ? Math.max(0, dailyLimit - u.today) : -1,
      series: u.series
    };
  });

  // busiest first
  out.sort((x, y) => y.total - x.total);

  res.status(200).json({
    days: days,
    backend: ratelimit.backendName(),
    accounts_total: out.length,
    requests_total: out.reduce((s, a) => s + a.total, 0),
    accounts: out
  });
};
