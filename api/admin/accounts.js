/* /api/admin/accounts  (also /v1/admin/accounts) — admin CRUD for client accounts.
   Requires a valid admin session (Authorization: Bearer <token>).
     GET    -> list accounts (no secrets)
     POST   -> create   { email, label?, plan?, password? }
     PATCH  -> update    { email, plan?, active?, label?, password?, resetPassword? }
     DELETE -> delete    { email }
   Persists to the Upstash store. Without the store, create returns the
   generated credentials + an FBA_ACCOUNTS_JSON entry to paste (no persistence),
   and list shows only read-only env accounts. Same-origin only (no CORS). */
const admin = require('../../lib/admin');
const accounts = require('../../lib/accounts');
const store = require('../../lib/store');
const { PLANS } = require('../../lib/keys');

function readBody(req) {
  return new Promise(resolve => {
    if (req.body != null) {
      if (typeof req.body === 'string') { try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); } }
      return resolve(req.body);
    }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 20000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const validPlan = p => !p || !!PLANS[p];

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!admin.configured()) { res.status(503).json({ error: 'admin_not_configured', message: 'Set FBA_ADMIN_PASSWORD to enable admin.' }); return; }
  if (!admin.requireAdmin(req, res)) return;

  try {
    // ---- list ----
    if (req.method === 'GET') {
      const list = await accounts.listAsync();
      res.status(200).json({ store_enabled: store.enabled(), count: list.length, accounts: list });
      return;
    }

    const body = await readBody(req);
    const email = String(body.email || '').trim().toLowerCase();

    // ---- create ----
    if (req.method === 'POST') {
      if (!validEmail(email)) { res.status(400).json({ error: 'invalid_email', message: 'A valid email is required.' }); return; }
      if (!validPlan(body.plan)) { res.status(400).json({ error: 'invalid_plan', message: 'Unknown plan.' }); return; }

      if (!store.enabled()) {
        // no persistence: generate + return an env entry to paste
        const salt = accounts.newSalt();
        const password = body.password || accounts.newPassword();
        const key = accounts.newKey();
        const rec = { salt: salt, hash: accounts.makeHash(password, salt), iterations: accounts.ITER, key: key, label: body.label || email, plan: body.plan || 'coverage', active: true };
        res.status(200).json({ ok: true, persisted: false, email: email, password: password, key: key, plan: rec.plan,
          env_entry: { [email]: rec },
          message: 'Store not configured — account not persisted. Add env_entry to FBA_ACCOUNTS_JSON and redeploy, or configure Upstash for live management.' });
        return;
      }
      const built = await accounts.createAsync({ email: email, label: body.label, plan: body.plan, password: body.password });
      res.status(201).json({ ok: true, persisted: true, email: built.rec.email, password: built.password, key: built.rec.key, plan: built.rec.plan });
      return;
    }

    // ---- update ----
    if (req.method === 'PATCH' || req.method === 'PUT') {
      if (!store.enabled()) { res.status(409).json({ error: 'store_unavailable', message: 'Configure Upstash to manage accounts at runtime.' }); return; }
      if (!validEmail(email)) { res.status(400).json({ error: 'invalid_email', message: 'A valid email is required.' }); return; }
      if (body.plan != null && !validPlan(body.plan)) { res.status(400).json({ error: 'invalid_plan', message: 'Unknown plan.' }); return; }
      const upd = await accounts.updateAsync(email, {
        label: body.label, plan: body.plan, active: body.active, password: body.password, resetPassword: body.resetPassword
      });
      res.status(200).json({ ok: true, email: upd.rec.email, plan: upd.rec.plan, active: upd.rec.active, label: upd.rec.label, password: upd.password || undefined });
      return;
    }

    // ---- delete ----
    if (req.method === 'DELETE') {
      if (!store.enabled()) { res.status(409).json({ error: 'store_unavailable', message: 'Configure Upstash to manage accounts at runtime.' }); return; }
      if (!validEmail(email)) { res.status(400).json({ error: 'invalid_email', message: 'A valid email is required.' }); return; }
      await accounts.deleteAsync(email);
      res.status(200).json({ ok: true, deleted: email });
      return;
    }

    res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) {
    const msg = String(e && e.message || e);
    const code = /exists/.test(msg) ? 409 : (/not_found/.test(msg) ? 404 : 500);
    res.status(code).json({ error: code === 409 ? 'conflict' : (code === 404 ? 'not_found' : 'server_error'), message: msg });
  }
};
