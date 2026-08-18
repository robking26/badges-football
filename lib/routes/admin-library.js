/* /api/admin/library  (also /v1/admin/library) — admin editor for the club
   database (the Library Manager in admin.html).

     GET  -> { clubs:[full records], count, branch, repo, canCommit }
     POST -> save the edited dataset. Body: { clubs:[...], message?, dryRun? }
             Validates, regenerates library.html + clubs-api.json +
             figma-plugin/ui.html, and commits all three back to GitHub via the
             Git Data API (atomic multi-file commit) on the configured branch.

   Requires a valid admin session (Authorization: Bearer <token>) — same auth
   as the account-management endpoints. Same-origin only (no CORS).

   Env:
     GITHUB_TOKEN   personal-access / fine-grained token with repo contents:write
     GITHUB_REPO    "owner/name"   (falls back to VERCEL_GIT_REPO_OWNER/SLUG)
     GITHUB_BRANCH  target branch  (falls back to VERCEL_GIT_COMMIT_REF, else "main")
*/
const fs = require('fs');
const path = require('path');
const admin = require('../admin');
const { computeLayers } = require('../colours');

const ROOT = path.join(__dirname, '..', '..');
const LIB = path.join(ROOT, 'library.html');
const API = path.join(ROOT, 'clubs-api.json');
const UI = path.join(ROOT, 'figma-plugin', 'ui.html');
// Full dataset (all clubs + `pub` flag). Lives under api/ so Vercel never serves
// it publicly — only this function reads it. Bundled via functions.includeFiles.
const MASTER = path.join(ROOT, 'api', '_data', 'clubs-master.json');
const MASTER_REL = 'api/_data/clubs-master.json';

const HEX = /^#[0-9A-Fa-f]{6}$/;
const CF_ALLOWED = new Set(['national', 'major', 'heuristic', 'unclassified']);
const DATA_RE = /window\.DATA\s*=\s*\[[\s\S]*?\];/;
const BUNDLED_RE = /const CLUBS_BUNDLED = \[[\s\S]*?\];/;

function readBody(req) {
  return new Promise(resolve => {
    if (req.body != null) {
      if (typeof req.body === 'string') { try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); } }
      return resolve(req.body);
    }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 24 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({ _parseError: true }); } });
    req.on('error', () => resolve({}));
  });
}

// Full master dataset (all clubs + pub). Falls back to library.html's window.DATA
// (marking every club published) if the master file doesn't exist yet.
function loadMaster() {
  if (fs.existsSync(MASTER)) {
    const arr = JSON.parse(fs.readFileSync(MASTER, 'utf8'));
    return arr.map(c => Object.assign({}, c, { pub: c.pub === 0 ? 0 : 1 }));
  }
  const html = fs.readFileSync(LIB, 'utf8');
  const m = html.match(/window\.DATA\s*=\s*(\[[\s\S]*?\]);/);
  if (!m) throw new Error('could not locate window.DATA in library.html and no master file');
  return JSON.parse(m[1]).map(c => Object.assign({}, c, { pub: 1 }));
}

function repoInfo() {
  let repo = process.env.GITHUB_REPO || '';
  if (!repo && process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG) {
    repo = process.env.VERCEL_GIT_REPO_OWNER + '/' + process.env.VERCEL_GIT_REPO_SLUG;
  }
  const branch = process.env.GITHUB_BRANCH || process.env.VERCEL_GIT_COMMIT_REF || 'main';
  return { repo, branch, token: process.env.GITHUB_TOKEN || '' };
}

/* ---- validation & normalisation of the incoming dataset ----
   Render fields (sf/ss/sh/bs) are the source of truth for the badge and are
   saved verbatim so hand-tuned crests are never flattened. p/s2/t3 are kept as
   colour metadata. */
function normalise(clubs) {
  if (!Array.isArray(clubs)) return { error: 'clubs must be an array' };
  if (clubs.length < 1 || clubs.length > 20000) return { error: 'clubs length out of range (' + clubs.length + ')' };
  const ids = new Set();
  const out = [];
  for (let idx = 0; idx < clubs.length; idx++) {
    const c = clubs[idx] || {};
    const where = 'club #' + idx + (c.s ? ' (' + c.s + ')' : '');
    const i = Number(c.i);
    if (!Number.isInteger(i) || i < 0) return { error: where + ': invalid id' };
    if (ids.has(i)) return { error: where + ': duplicate id ' + i };
    ids.add(i);
    const s = String(c.s == null ? '' : c.s).trim();
    if (!s) return { error: where + ': name (s) is required' };
    const l = String(c.l == null ? s : c.l).trim() || s;
    const country = String(c.c == null ? '' : c.c).trim();
    if (!country) return { error: where + ': country (c) is required' };
    const lg = String(c.lg == null ? '' : c.lg).trim();
    if (!lg) return { error: where + ': league (lg) is required' };
    const cf = CF_ALLOWED.has(c.cf) ? c.cf : 'heuristic';
    // semantic colours — the source of truth. The four shape layers (sf/ss/sh/bs)
    // are ALWAYS derived from these here, so the client only supplies p/s2/t3.
    const p = String(c.p || '').toUpperCase();
    const s2 = String(c.s2 || '').toUpperCase();
    const t3 = c.t3 == null || c.t3 === '' ? null : String(c.t3).toUpperCase();
    if (!HEX.test(p)) return { error: where + ': primary (p) must be a #RRGGBB hex (got "' + p + '")' };
    if (!HEX.test(s2)) return { error: where + ': secondary (s2) must be a #RRGGBB hex (got "' + s2 + '")' };
    if (t3 !== null && !HEX.test(t3)) return { error: where + ': tertiary (t3) must be a #RRGGBB hex or empty' };
    const L = computeLayers(p, s2, t3);
    const pub = c.pub === 0 || c.pub === false ? 0 : 1; // 1 = callable in the client API, 0 = admin-only
    out.push({ i, s, l, c: country, lg, cf, p, s2, t3, sf: L.sf, ss: L.ss, sh: L.sh, bs: L.bs, pub });
  }
  return { clubs: out };
}

/* The master holds every club (+ pub). The three client-facing artifacts —
   the gallery (library.html), the public API (clubs-api.json) and the plugin
   bundle — get ONLY the published subset, so unpublished clubs never reach a
   client. */
function buildFiles(clubs) {
  const published = clubs.filter(c => c.pub !== 0);

  // 1) master: full dataset with pub, admin-only
  const masterContent = JSON.stringify(clubs);

  // 2) library.html gallery: published clubs, without the internal pub field
  const libHtml = fs.readFileSync(LIB, 'utf8');
  if (!DATA_RE.test(libHtml)) throw new Error('window.DATA block not found in library.html');
  const galleryClubs = published.map(c => { const o = Object.assign({}, c); delete o.pub; return o; });
  const dataLiteral = 'window.DATA = ' + JSON.stringify(galleryClubs) + ';';
  const newLib = libHtml.replace(DATA_RE, () => dataLiteral);

  // 3) clubs-api.json + figma bundle: slim, published only (matches sync-plugin-data.py shape)
  const slim = published.map(c => ({ s: c.s, c: c.c, lg: c.lg, sf: c.sf, ss: c.ss, sh: c.sh, bs: c.bs }));
  const apiJson = JSON.stringify(slim);

  const uiHtml = fs.readFileSync(UI, 'utf8');
  if (!BUNDLED_RE.test(uiHtml)) throw new Error('CLUBS_BUNDLED block not found in figma-plugin/ui.html');
  const newUi = uiHtml.replace(BUNDLED_RE, () => 'const CLUBS_BUNDLED = ' + apiJson + ';');

  return {
    published: published.length,
    files: [
      { path: MASTER_REL, content: masterContent },
      { path: 'library.html', content: newLib },
      { path: 'clubs-api.json', content: apiJson },
      { path: 'figma-plugin/ui.html', content: newUi },
    ],
  };
}

/* ---- GitHub Git Data API: atomic multi-file commit ---- */
async function gh(token, repo, apiPath, method, body) {
  const r = await fetch('https://api.github.com/repos/' + repo + apiPath, {
    method: method || 'GET',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'badges-football-admin',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json; try { json = text ? JSON.parse(text) : {}; } catch (e) { json = { raw: text }; }
  if (!r.ok) { const err = new Error('GitHub ' + method + ' ' + apiPath + ' -> ' + r.status + ': ' + (json.message || text)); err.status = r.status; throw err; }
  return json;
}

async function commitToGitHub({ token, repo, branch }, files, message) {
  const ref = await gh(token, repo, '/git/ref/heads/' + encodeURIComponent(branch), 'GET');
  const baseSha = ref.object.sha;
  const baseCommit = await gh(token, repo, '/git/commits/' + baseSha, 'GET');
  const baseTree = baseCommit.tree.sha;

  const treeItems = [];
  for (const f of files) {
    const blob = await gh(token, repo, '/git/blobs', 'POST', { content: Buffer.from(f.content, 'utf8').toString('base64'), encoding: 'base64' });
    treeItems.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const tree = await gh(token, repo, '/git/trees', 'POST', { base_tree: baseTree, tree: treeItems });
  const commit = await gh(token, repo, '/git/commits', 'POST', { message: message, tree: tree.sha, parents: [baseSha] });
  await gh(token, repo, '/git/refs/heads/' + encodeURIComponent(branch), 'PATCH', { sha: commit.sha, force: false });
  return { sha: commit.sha, branch, url: commit.html_url };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  if (!admin.configured()) { res.status(503).json({ error: 'admin_not_configured', message: 'Set FBA_ADMIN_PASSWORD to enable admin.' }); return; }
  if (!admin.requireAdmin(req, res)) return;

  const info = repoInfo();

  try {
    if (req.method === 'GET') {
      const clubs = loadMaster();
      const published = clubs.reduce((n, c) => n + (c.pub !== 0 ? 1 : 0), 0);
      res.status(200).json({ clubs, count: clubs.length, published, repo: info.repo || null, branch: info.branch, canCommit: !!(info.token && info.repo) });
      return;
    }

    if (req.method === 'POST') {
      const body = await readBody(req);
      if (body._parseError) { res.status(400).json({ error: 'bad_json', message: 'Request body was not valid JSON.' }); return; }
      const norm = normalise(body.clubs);
      if (norm.error) { res.status(400).json({ error: 'validation_failed', message: norm.error }); return; }

      let built;
      try { built = buildFiles(norm.clubs); }
      catch (e) { res.status(500).json({ error: 'build_failed', message: e.message }); return; }
      const files = built.files;

      const summary = { count: norm.clubs.length, published: built.published, bytes: files.reduce((n, f) => n + Buffer.byteLength(f.content), 0), files: files.map(f => f.path) };

      if (body.dryRun) { res.status(200).json({ ok: true, dryRun: true, ...summary }); return; }

      if (!info.token || !info.repo) {
        res.status(503).json({ error: 'commit_not_configured', message: 'Set GITHUB_TOKEN and GITHUB_REPO to enable saving to the repository.', ...summary });
        return;
      }
      const message = (typeof body.message === 'string' && body.message.trim())
        ? body.message.trim().slice(0, 400)
        : ('Library Manager: update ' + norm.clubs.length + ' clubs');
      const commit = await commitToGitHub(info, files, message + '\n\nEdited via the admin Library Manager.');
      res.status(200).json({ ok: true, committed: true, commit, ...summary });
      return;
    }

    res.status(405).json({ error: 'method_not_allowed', message: 'Use GET or POST.' });
  } catch (e) {
    res.status(e.status && e.status < 500 ? 400 : 500).json({ error: 'library_error', message: String(e.message || e) });
  }
};
