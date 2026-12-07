// ROI calculator. Vanilla, no deps. Estimates only; all text via textContent/value.
(() => {
  const root = document.getElementById('roi');
  if (!root) return;
  const $ = (id) => root.querySelector('#' + id);
  const el = { tasks: $('roi-tasks'), hours: $('roi-hours'), rate: $('roi-rate'), cur: $('roi-cur'),
    pct: $('roi-pct'), pctOut: $('roi-pct-out'), budget: $('roi-budget'), cta: $('roi-cta') };
  const out = Object.fromEntries(['wk', 'mo', 'yr', 'cmo', 'cyr', 'note'].map((k) => [k, $('roi-out-' + k)]));
  const WEEKS = 52, MONTHS = 12;

  // Empty or junk input counts as 0; values clamp to the field's min/max.
  const num = (input) => {
    const min = Number(input.min) || 0, max = Number(input.max) || Infinity;
    const v = parseFloat(input.value);
    return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 0;
  };
  const clampField = (input) => { if (input.value !== '') input.value = String(num(input)); };

  let last = '';
  const calc = () => {
    const tasks = num(el.tasks), hours = num(el.hours), rate = num(el.rate);
    const pct = num(el.pct), budget = num(el.budget), cur = el.cur.value;
    const nf = (o) => new Intl.NumberFormat(undefined, o);
    const hrs = nf({ maximumFractionDigits: 1 });
    const money = nf({ style: 'currency', currency: cur, maximumFractionDigits: 0 });

    const wk = hours * (pct / 100), yr = wk * WEEKS, mo = yr / MONTHS;
    const cyr = yr * rate, cmo = cyr / MONTHS;

    el.pctOut.textContent = pct + '%';
    el.pct.setAttribute('aria-valuetext', pct + ' percent');
    out.wk.textContent = hrs.format(wk);
    out.mo.textContent = hrs.format(mo);
    out.yr.textContent = hrs.format(yr);
    out.cmo.textContent = money.format(cmo);
    out.cyr.textContent = money.format(cyr);

    let note = 'Enter your hours and hourly cost to see an estimate.';
    if (wk > 0 && rate > 0) {
      note = 'Estimate only: about ' + hrs.format(wk) + ' hours a week and ' + money.format(cmo) + ' a month saved. ';
      if (budget > 0 && cmo > 0) {
        const m = budget / cmo;
        note += 'a ' + money.format(budget) + ' project would pay for itself in roughly ' +
          (m < 1 ? 'under 1 month' : hrs.format(m) + ' months') + ' if the time saved is fully realised.';
      } else {
        note += 'add a project budget to see roughly how many months it takes to pay back.';
      }
    }
    out.note.textContent = note;

    last = 'Time-saved estimate from the ROI calculator: ' + tasks + ' repetitive task(s), ' +
      hours + ' h/week, ' + pct + '% automatable at ' + money.format(rate) + '/h. About ' +
      hrs.format(wk) + ' h/week and ' + money.format(cmo) + '/month saved.' +
      (budget > 0 ? ' Budget in mind: ' + money.format(budget) + '.' : '');
  };

  root.addEventListener('input', calc);
  root.addEventListener('change', (e) => { if (e.target.matches && e.target.matches('input[type=number]')) clampField(e.target); calc(); });

  // CTA: same-page form, so write the summary straight into the textarea (never overwrite typing).
  el.cta.addEventListener('click', () => {
    const msg = document.getElementById('message');
    if (!msg) return;
    const base = msg.value.replace(/\n*Time-saved estimate from the ROI calculator:[^\n]*/g, '').trim();
    msg.value = (base ? base + '\n\n' : '') + last;
    msg.dispatchEvent(new Event('input', { bubbles: true }));
  });

  calc();
})();
