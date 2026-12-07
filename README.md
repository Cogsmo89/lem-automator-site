# Lem Automator

Personal site for **Lemuel Duyag** — automation expert specializing in n8n, Make.com, Zapier, and GoHighLevel.

🌐 **Live:** [lemautomator.work](https://lemautomator.work)

## Stack

- Static HTML / CSS / vanilla JS — no build step
- Hosted on **Vercel** (contact form via `/api/contact` + Resend)
- DNS on **Cloudflare**
- Designed for SEO: JSON-LD `ProfessionalService` schema, Open Graph, sitemap, robots

## Local development

Just open `index.html` in a browser, or run a local server:

```bash
# Python
python -m http.server 8000

# Node
npx serve

# PHP
php -S localhost:8000
```

## Deploy

Push to `main` — Vercel auto-deploys. No build step; the only server-side
code is in `api/`. `.vercelignore` keeps tooling and tests out of the public site.

Environment variables in Vercel:

| Key | Required | Where to get it |
| --- | --- | --- |
| `RESEND_API_KEY` | yes | https://resend.com/api-keys |
| `FORM_SECRET` | recommended | Any long random string — `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Falls back to `RESEND_API_KEY` if unset. |
| `TURNSTILE_SITE_KEY` | optional | https://dash.cloudflare.com → Turnstile |
| `TURNSTILE_SECRET_KEY` | optional | Same widget as above |

Set both Turnstile keys to switch the CAPTCHA on; leave them blank and the form
skips it. No code change either way.

### Form abuse defences

`/api/contact` applies these in order, cheapest first:

1. **Origin allowlist** — a script POSTing straight at the endpoint sends no
   `Origin`, which is how the form was being abused.
2. **Rate limit** — 3 per 10 min and 12 per day per address. In-memory, so it is
   best-effort across serverless instances.
3. **Honeypots** — `bot-field` and `homepage_url`.
4. **Signed token** — HMAC, bound to a hash of the requester's address, valid
   from 3 s to 2 h. Issued by `/api/form-token`.
5. **Turnstile** — when configured.
6. **Content scoring** — links, known spam phrases, gibberish runs. Above the
   hard threshold the message is dropped; borderline mail is still delivered,
   subject-tagged `[possible spam]`, so a misjudgement never loses a real lead.

Anything rejected as a bot gets `200 OK` so it neither retries nor adapts. An
expired token or a changed network is not treated as a bot: the API answers
`400` with `retry: true` and the page re-mints the token and resends once.

## Structure

```
.
├── index.html            # Single-page site (incl. #roi calculator)
├── styles.css            # Site styles
├── pages.css             # Subpage styles (blog, work, templates)
├── roi.css / roi.js      # Time-saved calculator (home page only)
├── script.js             # Reveal animations, tilt, form handler
├── blog/                 # index.html, posts (*.html), feed.xml (RSS)
├── claude/               # Claude specialist page + claude.css
├── ai/                   # AI automation expert hub (reuses claude/claude.css)
├── n8n/ make/ zapier/ gohighlevel/   # tool pages (reuse claude/claude.css)
├── full-stack/           # Full stack developer page
├── about/                # About page (ProfilePage + Person JSON-LD)
├── ai-automation-philippines/  # Philippines / time-zone landing page
├── work/                 # Case studies: index.html + one page per build
├── templates/            # index.html, templates.json, templates.js/.css, files/
├── api/contact.js        # Contact form -> Resend
├── api/form-token.js     # Issues the anti-spam token
├── api/template-request.js # Template waitlist -> Resend
├── api/_lib/guard.js     # Origin, token, rate limit, spam scoring
├── tests/                # node --test tests/*.test.js
├── vercel.json           # Headers, caching, function includeFiles
├── images/               # Logo, portrait, social/tool icons
├── robots.txt
├── llms.txt
└── sitemap.xml
```

Subpages use absolute paths (`/styles.css`, `/blog/`). `vercel.json` has no
`cleanUrls`, so link posts and case studies with the `.html` extension.

## Pages

- `/blog/` insights index plus 3 posts, RSS at `/blog/feed.xml`.
- `/work/` case-study index plus 4 pages (lead qualifier, voice agent, RAG assistant, content engine).
- `/templates/` starter workflow gallery with an email waitlist.
- `/claude/` Claude specialist landing page (`claude/index.html`, `claude/claude.css`). Linked from every footer, the home `#stack` and `#services`, not the primary nav (already 9 items).
- `/ai/` AI automation expert hub (`ai/index.html`, reuses `claude/claude.css`). Linked from every footer, the home `#services` and the Claude page, not the primary nav.
- `/n8n/`, `/make/`, `/zapier/`, `/gohighlevel/` tool landing pages (each `index.html`, reuse `claude/claude.css`). Linked from every footer and the home `#stack` chips, not the primary nav. Each has a visible TODO for a real client result.
- `/industries/` hub plus `law-firms/`, `hvac/` and `home-care/` pages (each `index.html`, reuse `claude/claude.css`). Linked from every footer, the home `#sites` intro and the GoHighLevel page. Example scenarios are labelled illustrative.
- `/about/` About page (`about/index.html`): story, how I work, credentials, community photos, quotes, profile links. Linked from every footer, the home About section and blog bylines.
- `/ai-automation-philippines/` Philippines landing page (hours, time zones, what I build). Linked from every footer, the home FAQ, and the GoHighLevel and full-stack pages.
- `/full-stack/` full stack developer page (`full-stack/index.html`, reuses `claude/claude.css`). Linked from every footer, the home hero and `#sites` intro, and the AI page.
- `/#roi` time-saved calculator. It writes a summary into the contact form message.

## Adding content

**Blog post:** copy an existing `blog/*.html`, edit title, description, canonical, JSON-LD
and body, add a card to `blog/index.html`, an `<item>` to `blog/feed.xml`, and a
`<url>` to `sitemap.xml` and a line in `llms.txt`. Remove the `DRAFT` comment when reviewed.

**Case-study results:** each `work/*.html` has `[TODO]` placeholders (`.todo`) for
results and client quote. Replace with real, verifiable data or delete the section.
Never publish invented numbers.

**Template:** put the file in `templates/files/`, set `status` to `"available"` and
`file` to `"/templates/files/<name>"` in `templates/templates.json`, then edit that
card's badge and button in `templates/index.html` by hand (the HTML is not
rendered from the JSON; keep both in sync). Files in `templates/files/` are
publicly fetchable, so the email gate is soft.

## Template waitlist endpoint

`POST /api/template-request` reuses `guard.js` (origin check, rate limit 5 per
10 min and 15 per day, honeypots `bot-field` and `homepage_url`, signed token,
Turnstile when set). Needs `RESEND_API_KEY`; optional `FORM_SECRET` and
`TURNSTILE_*`, same as the contact form. Signups are only emailed to you, not
stored. `vercel.json` `functions.includeFiles` bundles `templates/templates.json`.

## TODO (owner)

- Fill or remove every `[TODO]` on the 4 `work/*.html` pages.
- Review the 3 blog drafts; verify vendor pricing-unit and n8n license wording; remove DRAFT markers.
- Confirm the RSS author email in `blog/feed.xml` is OK to publish.
- Confirm calculator defaults (5 tasks, 10 h/week, 25/h, 70%).
- Add real template files and flip their status.
- Add `RESEND_API_KEY` (and optional keys) in Vercel; the template endpoint returns 500 without it.
- Store waitlist signups (CRM or sheet) if you want a real list.
- Mention the template waitlist emails in `privacy.html`.
- Browser-test everything: no page here has been viewed in a browser.

Note: bump `?v=` on every CSS/JS change (files are cached immutable).

## Contact

Email: **lemuelduyag@gmail.com** · Phone: **+63 909 982 3972**
