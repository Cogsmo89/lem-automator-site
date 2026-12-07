// Run with: node --test tests/template-request.test.js
const test = require('node:test');
const assert = require('node:assert');

process.env.RESEND_API_KEY = 're_test';
const handler = require('../api/template-request');
const formToken = require('../api/form-token');
const templates = require('../templates/templates.json');

const realNow = Date.now;
let n = 0;
const freshIp = () => `10.1.${++n}.1`;
const makeReq = (ip, method, body, origin = 'https://lemautomator.work') => ({
  method, body, headers: { ...(origin ? { origin } : {}), 'x-forwarded-for': ip },
});

async function call(h, req) {
  const res = {
    code: 200, body: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; },
    json(j) { this.body = j; return this; },
  };
  await h(req, res);
  return res;
}

async function agedToken(ip) {
  Date.now = () => realNow() - 10000;
  try { return (await call(formToken, makeReq(ip, 'GET'))).body.token; }
  finally { Date.now = realNow; }
}

function mockResend() {
  const calls = [];
  global.fetch = async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return { ok: true, text: async () => '' }; };
  return calls;
}

const base = { email: 'ada@example.com', name: 'Ada', templateId: templates[0].id, consent: true };
let rcptN = 0; // unique recipient per call so the per-recipient cap does not interfere
const post = async (extra = {}, ip = freshIp()) =>
  call(handler, makeReq(ip, 'POST', { ...base, email: `ada${++rcptN}@example.com`, token: await agedToken(ip), ...extra }));

test('GET is not allowed', async () => {
  assert.equal((await call(handler, makeReq(freshIp(), 'GET'))).code, 405);
});

test('bad origin is forbidden', async () => {
  const calls = mockResend();
  const res = await call(handler, makeReq(freshIp(), 'POST', base, 'https://evil.example'));
  assert.equal(res.code, 403);
  assert.equal(calls.length, 0);
});

test('honeypot gets silent 200 and sends nothing', async () => {
  const calls = mockResend();
  for (const f of ['bot-field', 'homepage_url']) {
    const res = await post({ [f]: 'x' });
    assert.equal(res.code, 200);
  }
  assert.equal(calls.length, 0);
});

test('invalid email is rejected', async () => {
  const calls = mockResend();
  const res = await post({ email: 'nope' });
  assert.equal(res.code, 400);
  assert.equal(calls.length, 0);
});

test('unknown templateId is rejected', async () => {
  const calls = mockResend();
  const res = await post({ templateId: 'nope' });
  assert.equal(res.code, 400);
  assert.equal(calls.length, 0);
});

test('missing consent is rejected', async () => {
  mockResend();
  assert.equal((await post({ consent: false })).code, 400);
});

test('coming-soon notifies Lem and confirms to requester', async () => {
  const calls = mockResend();
  const res = await post({ name: '<b>Ada</b>' });
  assert.equal(res.code, 200);
  assert.equal(res.body.status, 'coming-soon');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].body.to, ['lemuelduyag@gmail.com']);
  assert.match(calls[1].body.to[0], /^ada\d+@example\.com$/);
  assert.ok(!calls[0].body.html.includes('<b>Ada'));
});

test('available template emails the download link', async () => {
  const calls = mockResend();
  const orig = { ...templates[1] };
  Object.assign(templates[1], { status: 'available', file: '/templates/files/x.json' });
  try {
    const res = await post({ templateId: templates[1].id });
    assert.equal(res.body.status, 'available');
    assert.ok(calls[1].body.html.includes('https://lemautomator.work/templates/files/x.json'));
  } finally { Object.assign(templates[1], orig); }
});

test('rate limit trips after 5 requests in the window', async () => {
  mockResend();
  const ip = freshIp();
  let last;
  for (let i = 0; i < 6; i++) last = await post({}, ip);
  assert.equal(last.code, 429);
});

test('per-recipient cap: third request to same address is silently dropped', async () => {
  const calls = mockResend();
  for (let i = 0; i < 3; i++) await post({ email: 'victim@example.com' });
  assert.equal(calls.length, 4);
});

test('email with comma or angle brackets is rejected', async () => {
  const calls = mockResend();
  for (const email of ['a@x.com,b@y.com', '"x"<a@b.co>']) assert.equal((await post({ email })).code, 400);
  assert.equal(calls.length, 0);
});
