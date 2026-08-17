/* Shared transactional email via Resend (zero dependencies). Used for quota
   alerts; the contact-form endpoint has its own inline sender. */

function configured() {
  return !!(process.env.RESEND_API_KEY && process.env.LEAD_FROM_EMAIL &&
    (process.env.ALERT_TO_EMAIL || process.env.LEAD_TO_EMAIL));
}

async function sendEmail(opts) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('resend_not_configured');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: opts.from,
      to: Array.isArray(opts.to) ? opts.to : [opts.to],
      reply_to: opts.replyTo,
      subject: opts.subject,
      text: opts.text
    })
  });
  if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text().catch(() => '')));
  return r.json();
}

module.exports = { configured, sendEmail };
