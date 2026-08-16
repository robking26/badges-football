/* POST /api/lead  (also /v1/lead)
   Receives a contact/demo submission from the landing page and emails it to
   the sales inbox via Resend. No API key required (public form), but protected
   by a honeypot field and light per-IP rate limiting. The client also keeps a
   localStorage copy, so delivery is best-effort from the page's perspective.

   Env: RESEND_API_KEY, LEAD_TO_EMAIL, LEAD_FROM_EMAIL (a verified sender). */
const ratelimit = require('../lib/ratelimit');

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function readBody(req) {
  return new Promise(resolve => {
    if (req.body != null) {
      if (typeof req.body === 'string') { try { return resolve(JSON.parse(req.body)); } catch (e) { return resolve({}); } }
      return resolve(req.body);
    }
    let data = '';
    req.on('data', c => { data += c; if (data.length > 100000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

function clean(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 300); }
function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }

async function sendResend(payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text().catch(() => '')));
  return r.json();
}

module.exports = async (req, res) => {
  cors(res);
  if (req.method === 'OPTIONS') { res.status(204).end(); return; }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed', message: 'Use POST.' }); return; }

  // light per-IP rate limit (anti-abuse)
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  try {
    const rl = await ratelimit.consume({ owner: 'lead:' + ip, rpm: 5, daily: 50 });
    if (!rl.ok) { res.setHeader('Retry-After', String(rl.retryAfter || 60)); res.status(429).json({ error: 'rate_limited', message: 'Too many submissions. Try again shortly.' }); return; }
  } catch (e) { /* fail open */ }

  const body = await readBody(req);

  // honeypot: bots fill hidden fields — accept silently, do nothing
  if (clean(body.company_website) || clean(body.website)) { res.status(200).json({ ok: true }); return; }

  const email = clean(body.email, 200);
  if (!validEmail(email)) { res.status(400).json({ error: 'invalid_email', message: 'A valid work email is required.' }); return; }

  const lead = {
    email: email,
    company: clean(body.company, 200),
    name: clean(body.name, 200),
    product: clean(body.product, 100),
    coverage: clean(body.coverage, 100),
    provider: clean(body.provider, 200),
    volume: clean(body.volume, 100),
    use: clean(body.use, 2000)
  };

  const to = process.env.LEAD_TO_EMAIL;
  const from = process.env.LEAD_FROM_EMAIL;
  if (!process.env.RESEND_API_KEY || !to || !from) {
    // Not configured yet — the client still has its localStorage copy.
    console.log(JSON.stringify({ t: 'lead_unrouted', domain: email.split('@')[1], company: lead.company }));
    res.status(200).json({ ok: true, delivered: false, reason: 'email_not_configured' });
    return;
  }

  const lines = [
    'New badges.football enquiry',
    '',
    'Email:      ' + lead.email,
    'Company:    ' + (lead.company || '—'),
    'Name:       ' + (lead.name || '—'),
    'Product:    ' + (lead.product || '—'),
    'Coverage:   ' + (lead.coverage || '—'),
    'Provider:   ' + (lead.provider || '—'),
    'Volume:     ' + (lead.volume || '—'),
    '',
    'Intended use:',
    lead.use || '—'
  ].join('\n');

  try {
    await sendResend({
      from: from,
      to: [to],
      reply_to: lead.email,
      subject: 'New enquiry — ' + (lead.company || lead.email),
      text: lines
    });
    console.log(JSON.stringify({ t: 'lead_delivered', domain: email.split('@')[1], company: lead.company }));
    res.status(200).json({ ok: true, delivered: true });
  } catch (e) {
    console.error(JSON.stringify({ t: 'lead_error', message: String(e && e.message || e) }));
    res.status(200).json({ ok: true, delivered: false, reason: 'send_failed' });
  }
};
