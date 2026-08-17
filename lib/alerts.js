/* Quota alerts — email the operator when a client crosses a share of their
   daily request quota. Fires at a warning threshold (default 80%) and again at
   100%. Triggered inline from authorize() on the exact request that crosses a
   threshold (atomic INCR makes each count appear once), with a best-effort
   store guard against duplicate sends across instances.

   Env: RESEND_API_KEY, LEAD_FROM_EMAIL, ALERT_TO_EMAIL (falls back to
   LEAD_TO_EMAIL), FBA_ALERT_PERCENT (default 80). */

const store = require('./store');
const email = require('./email');

function warnPct() {
  const p = parseInt(process.env.FBA_ALERT_PERCENT, 10);
  return (p > 0 && p < 100) ? p / 100 : 0.8;
}
function today() { try { return new Date().toISOString().slice(0, 10); } catch (e) { return 'na'; } }

async function maybeAlertQuota(rec, used) {
  if (!rec || !rec.daily || rec.daily <= 0 || !used) return;
  const warnAt = Math.ceil(rec.daily * warnPct());

  let threshold = null, label = null;
  if (used === rec.daily) { threshold = 'limit'; label = '100%'; }
  else if (used === warnAt) { threshold = 'warn'; label = Math.round(warnPct() * 100) + '%'; }
  if (!threshold) return;
  if (!email.configured()) return;

  // once-per-day-per-threshold guard (best-effort; INCR already makes crossing unique)
  if (store.enabled()) {
    try { const ok = await store.setNX('alert:' + rec.owner + ':' + today() + ':' + threshold, 172800); if (!ok) return; }
    catch (e) { /* proceed */ }
  }

  const to = process.env.ALERT_TO_EMAIL || process.env.LEAD_TO_EMAIL;
  const from = process.env.LEAD_FROM_EMAIL;
  const name = rec.label || rec.owner;
  const pctUsed = Math.round((used / rec.daily) * 100);
  const subject = 'Quota alert: ' + name + ' at ' + label + ' of daily limit';
  const text = [
    'Client "' + name + '" (' + rec.owner + ') has used ' + used + ' of ' + rec.daily + ' requests today (' + pctUsed + '%).',
    '',
    'Plan:  ' + rec.plan,
    'Owner: ' + rec.owner,
    threshold === 'limit'
      ? 'They have reached their daily limit — further requests today will be rate-limited (429).'
      : 'They are approaching their daily limit.'
  ].join('\n');

  try {
    await email.sendEmail({ from: from, to: to, subject: subject, text: text });
    console.log(JSON.stringify({ t: 'quota_alert', owner: rec.owner, threshold: threshold, used: used, daily: rec.daily }));
  } catch (e) {
    console.error(JSON.stringify({ t: 'quota_alert_error', message: String(e && e.message || e) }));
  }
}

module.exports = { maybeAlertQuota, warnPct };
