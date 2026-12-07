// Template waitlist / download endpoint. Same defences as api/contact.js.
// Requires RESEND_API_KEY. Optional: FORM_SECRET, TURNSTILE_SECRET_KEY.

const path = require('path');
const {
  clientIp, ipPrefix, originAllowed, verifyToken, rateLimit, verifyTurnstile,
} = require('./_lib/guard');
// Literal path.join so Vercel's file tracer bundles the JSON with this function.
const TEMPLATES = require(path.join(__dirname, '..', 'templates', 'templates.json'));

const TO_EMAIL = 'lemuelduyag@gmail.com';
const FROM_EMAIL = 'LemAutomator <noreply@lemautomator.work>';
const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const SITE = 'https://lemautomator.work';
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
const oneLine = (s) => String(s).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);

function parseBody(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch (e) { return {}; }
}

const silentOk = (res) => res.status(200).json({ ok: true });

async function send(payload) {
  const r = await fetch(RESEND_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM_EMAIL, ...payload }),
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) {
    console.error('[template-request] Resend rejected:', r.status, await r.text());
    throw new Error('send failed');
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!process.env.RESEND_API_KEY) {
    console.error('[template-request] RESEND_API_KEY is not set');
    return res.status(500).json({ error: 'Mail is not configured. Please email me directly.' });
  }

  const ip = clientIp(req);
  if (!originAllowed(req)) {
    console.warn('[template-request] blocked: bad origin', ip);
    return res.status(403).json({ error: 'Forbidden' });
  }

  for (const [suffix, max, window] of [['burst', 5, 10 * 60 * 1000], ['daily', 15, 24 * 60 * 60 * 1000]]) {
    const limit = rateLimit(`template:${suffix}:${ipPrefix(ip)}`, max, window);
    if (!limit.ok) {
      res.setHeader('Retry-After', String(limit.retryAfter));
      return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }
  }

  const body = parseBody(req.body);

  if (body['bot-field'] || body.homepage_url) return silentOk(res);

  const token = verifyToken(body.token, req);
  if (!token.ok) {
    console.warn('[template-request] blocked: token', token.reason, ip);
    if (token.reason === 'expired') return res.status(400).json({ retry: true, error: 'This form expired. Please reload the page and try again.' });
    if (token.reason === 'ip-mismatch') return res.status(400).json({ retry: true, error: 'Your connection changed. Please send again.' });
    if (token.reason === 'too-fast') return res.status(400).json({ error: 'That was quick. Please take a moment and send again.' });
    return silentOk(res);
  }

  const turnstile = await verifyTurnstile(body.turnstileToken, req);
  if (!turnstile.ok) {
    return res.status(400).json({ error: 'Verification failed. Please reload the page and try again.' });
  }

  const email = String(body.email || '').trim();
  const name = String(body.name || '').trim();
  if (!EMAIL_RE.test(email) || email.length > 200) {
    return res.status(400).json({ error: 'That email address looks invalid.' });
  }
  if (name.length > 120) return res.status(400).json({ error: 'The name field is too long.' });
  if (!(body.consent === true || body.consent === 'on' || body.consent === 'true')) {
    return res.status(400).json({ error: 'Please tick the consent box to continue.' });
  }
  const tpl = TEMPLATES.find((t) => t.id === body.templateId);
  if (!tpl) return res.status(400).json({ error: 'Unknown template.' });
  // Cap mail per recipient so the endpoint cannot be used to spam a third party.
  if (!rateLimit(`template:rcpt:${email.toLowerCase()}`, 2, 24 * 60 * 60 * 1000).ok) return silentOk(res);

  const available = tpl.status === 'available' && tpl.file;
  const who = name ? `${esc(name)} &lt;${esc(email)}&gt;` : esc(email);

  try {
    // Notify Lem first: the lead is what matters if the second send fails.
    await send({
      to: [TO_EMAIL],
      reply_to: email,
      subject: `Template ${available ? 'download' : 'waitlist'}: ${oneLine(tpl.title)}`,
      html: `<h2>Template ${available ? 'download' : 'waitlist signup'}</h2>
        <p><strong>Template:</strong> ${esc(tpl.title)} (${esc(tpl.id)})</p>
        <p><strong>From:</strong> ${who}</p>
        <p><strong>Marketing consent:</strong> yes</p>`,
    });

    // No caller-controlled text in the mail to the recipient.
    const hello = 'Hi,';
    const html = available
      ? `<p>${hello}</p><p>Here is your download for <strong>${esc(tpl.title)}</strong>:</p>
         <p><a href="${esc(SITE + tpl.file)}">${esc(SITE + tpl.file)}</a></p>
         <p>Reply to this email if you get stuck.</p><p>Lem</p>`
      : `<p>${hello}</p><p>You are on the list for <strong>${esc(tpl.title)}</strong>.
         I will email you when it is ready.</p><p>Lem</p>`;
    await send({
      to: [email],
      reply_to: TO_EMAIL,
      subject: available ? `Your template: ${oneLine(tpl.title)}` : `You're on the list: ${oneLine(tpl.title)}`,
      html,
    });
    return res.status(200).json({ ok: true, status: available ? 'available' : 'coming-soon' });
  } catch (err) {
    console.error('[template-request] failure:', err);
    return res.status(502).json({ error: 'Could not send right now. Please try again.' });
  }
};
