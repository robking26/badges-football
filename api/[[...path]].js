/* Single catch-all API function — routes every /v1/* (and /api/*) request to
   the right handler in lib/routes. Consolidated into one serverless function
   so the whole API fits within Vercel's Hobby-plan function limit. */

const routes = {
  root:           require('../lib/routes/root.js'),
  clubs:          require('../lib/routes/clubs.js'),
  account:        require('../lib/routes/account.js'),
  providers:      require('../lib/routes/providers.js'),
  login:          require('../lib/routes/login.js'),
  lead:           require('../lib/routes/lead.js'),
  badge:          require('../lib/routes/badge.js'),
  badgeSlug:      require('../lib/routes/badge-slug.js'),
  clubSlug:       require('../lib/routes/club-slug.js'),
  teamsResolve:   require('../lib/routes/teams-resolve.js'),
  mappingsImport: require('../lib/routes/mappings-import.js'),
  mappingsIndex:  require('../lib/routes/mappings-index.js'),
  adminLogin:     require('../lib/routes/admin-login.js'),
  adminAccounts:  require('../lib/routes/admin-accounts.js'),
  adminUsage:     require('../lib/routes/admin-usage.js')
};

function notFound(res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(404).json({ error: 'not_found', message: 'Unknown endpoint. See /v1 for the API index.' });
}

module.exports = (req, res) => {
  req.query = req.query || {};
  let seg = req.query.path || [];
  if (typeof seg === 'string') seg = seg.split('/').filter(Boolean);
  // tolerate an optional leading "v1" if a request reaches /api/v1/...
  if (seg[0] === 'v1') seg = seg.slice(1);

  const p0 = seg[0], p1 = seg[1];
  if (!p0) return routes.root(req, res);

  switch (p0) {
    case 'clubs':     return routes.clubs(req, res);
    case 'account':   return routes.account(req, res);
    case 'providers': return routes.providers(req, res);
    case 'login':     return routes.login(req, res);
    case 'lead':      return routes.lead(req, res);
    case 'badge':
      if (p1) { req.query.slug = p1; return routes.badgeSlug(req, res); }
      return routes.badge(req, res);
    case 'club':
      if (p1) req.query.slug = p1;
      return routes.clubSlug(req, res);
    case 'teams':
      if (p1 === 'resolve') return routes.teamsResolve(req, res);
      break;
    case 'mappings':
      if (p1 === 'import') return routes.mappingsImport(req, res);
      return routes.mappingsIndex(req, res);
    case 'admin':
      if (p1 === 'login')    return routes.adminLogin(req, res);
      if (p1 === 'accounts') return routes.adminAccounts(req, res);
      if (p1 === 'usage')    return routes.adminUsage(req, res);
      break;
  }
  return notFound(res);
};
