// Template waitlist/download form. Mirrors the token handshake in /script.js.
(() => {
  const form = document.getElementById('template-form');
  if (!form) return;
  const status = form.querySelector('.form-status');
  const button = form.querySelector('button[type="submit"]');
  const select = document.getElementById('tpl-id');
  const MIN_AGE_MS = 3250; // server refuses tokens younger than 3s
  let guardPromise = null;
  let widget = null;

  const loadScript = (src) => new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = ok; s.onerror = () => bad(new Error('script failed'));
    document.head.appendChild(s);
  });

  function initGuard(force = false) {
    if (force) guardPromise = null;
    if (guardPromise) return guardPromise;
    guardPromise = fetch('/api/form-token', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('token request failed'))))
      .then(async (data) => {
        data.readyAt = Date.now() + MIN_AGE_MS;
        if (data.sitekey) {
          try {
            if (!window.turnstile) await loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');
            const slot = form.querySelector('[data-turnstile]');
            if (slot && widget === null) {
              slot.hidden = false;
              widget = window.turnstile.render(slot, { sitekey: data.sitekey, theme: 'dark', size: 'flexible' });
            }
          } catch (e) { console.warn('[templates] Turnstile unavailable', e); }
        }
        return data;
      })
      .catch((e) => { guardPromise = null; throw e; });
    return guardPromise;
  }

  const wait = (g) => new Promise((r) => setTimeout(r, Math.max(0, g.readyAt - Date.now())));
  const resetWidget = () => { if (window.turnstile && widget !== null) window.turnstile.reset(widget); };
  const say = (msg, isError) => { status.textContent = msg; status.style.color = isError ? '#f472b6' : ''; };

  form.addEventListener('focusin', () => { initGuard().catch(() => {}); }, { once: true });

  // Card buttons choose the template and move the visitor to the form.
  document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    select.value = b.dataset.pick;
    document.getElementById('get').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    document.getElementById('tpl-email').focus({ preventScroll: true });
  }));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const raw = Object.fromEntries(new FormData(form).entries());
    const data = {
      templateId: raw.templateId, name: raw.name || '', email: raw.email || '',
      consent: form.elements.consent.checked,
      'bot-field': raw['bot-field'] || '', homepage_url: raw.homepage_url || '',
    };
    if (!data.email) return say('Please enter your email.', true);
    if (!data.consent) return say('Please tick the consent box to continue.', true);

    say('Sending…');
    button.disabled = true;
    try {
      let guard;
      try { guard = await initGuard(); }
      catch (e) { return say('Could not verify your browser. Please reload the page and try again.', true); }
      await wait(guard);
      data.token = guard.token;
      if (guard.sitekey && widget !== null) data.turnstileToken = window.turnstile.getResponse(widget) || '';

      const post = () => fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      let res = await post();
      let payload = await res.json().catch(() => ({}));

      if (res.status === 400 && payload.retry) {
        const fresh = await initGuard(true).catch(() => null);
        if (fresh) {
          resetWidget();
          await wait(fresh);
          data.token = fresh.token;
          if (widget !== null) data.turnstileToken = window.turnstile.getResponse(widget) || '';
          res = await post();
          payload = await res.json().catch(() => ({}));
        }
      }

      if (!res.ok) { resetWidget(); return say(payload.error || 'Something went wrong. Please try again.', true); }
      say(payload.status === 'available'
        ? 'Check your inbox for the download link.'
        : 'You are on the list. I will email you when it is ready.');
      form.reset();
      resetWidget();
      initGuard(true).catch(() => {});
    } catch (e) {
      say('Network error. Please try again, or email me directly.', true);
    } finally {
      button.disabled = false;
    }
  });
})();
