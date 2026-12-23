/* Single API function. Every /v1/* path is mapped by vercel.json to
   /api/main?ep=<endpoint> (+ any params), so routing never relies on
   catch-all dynamic-segment binding (which Vercel drops for rewrites).
   Keeps the whole API within one serverless function (Hobby-plan limit). */

const root           = require('../lib/routes/root.js');
const clubs          = require('../lib/routes/clubs.js');
const account        = require('../lib/routes/account.js');
const signup         = require('../lib/routes/signup.js');
const providers      = require('../lib/routes/providers.js');
const login          = require('../lib/routes/login.js');
const lead           = require('../lib/routes/lead.js');
const badge          = require('../lib/routes/badge.js');
const badgeSlug      = require('../lib/routes/badge-slug.js');
const clubSlug       = require('../lib/routes/club-slug.js');
const teamsResolve   = require('../lib/routes/teams-resolve.js');
const mappingsImport = require('../lib/routes/mappings-import.js');
const mappingsIndex  = require('../lib/routes/mappings-index.js');
const coverage       = require('../lib/routes/coverage.js');
const adminLogin     = require('../lib/routes/admin-login.js');
const adminAccounts  = require('../lib/routes/admin-accounts.js');
const adminUsage     = require('../lib/routes/admin-usage.js');
const adminLibrary   = require('../lib/routes/admin-library.js');

module.exports = (req, res) => {
  req.query = req.query || {};
  const ep = req.query.ep || 'root';
  const hasSlug = req.query.slug != null && req.query.slug !== '';

  switch (ep) {
    case 'root':            return root(req, res);
    case 'clubs':           return clubs(req, res);
    case 'account':         return account(req, res);
    case 'signup':          return signup(req, res);
    case 'providers':       return providers(req, res);
    case 'login':           return login(req, res);
    case 'lead':            return lead(req, res);
    case 'badge':           return hasSlug ? badgeSlug(req, res) : badge(req, res);
    case 'club':            return clubSlug(req, res);
    case 'teams-resolve':   return teamsResolve(req, res);
    case 'coverage':        return coverage(req, res);
    case 'mappings':        return mappingsIndex(req, res);
    case 'mappings-import': return mappingsImport(req, res);
    case 'admin-login':     return adminLogin(req, res);
    case 'admin-accounts':  return adminAccounts(req, res);
    case 'admin-usage':     return adminUsage(req, res);
    case 'admin-library':   return adminLibrary(req, res);
    default:
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.status(404).json({ error: 'not_found', message: 'Unknown endpoint. See /v1 for the API index.' });
  }
};
