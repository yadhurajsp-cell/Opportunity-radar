# Security review

_Reviewed: 2026-12-17 (Milestone 10). This records what was checked, what was changed, and — just
as importantly — what is still weak. A review that only lists wins is not a review._

## How access is decided

| Area | Who can reach it | Where the check happens |
| --- | --- | --- |
| Landing, sign-in, sign-up, password reset | Anyone | — |
| `/api/health` | Anyone | Returns only `ok` or `degraded`; no counts, versions or configuration |
| Every page under `(app)` | Signed-in users | `requireUser()` in the `(app)` layout **and** again in each page |
| `/admin`, `/admin/duplicates` | Admins only | `requireAdmin()` in each page |
| Admin server actions | Admins only | `requireAdmin()` as the first line of every action |
| `/design-system` | Anyone while developing, admins once deployed | `requireAdmin()` when `NODE_ENV=production` |

Two rules this follows:

- **Hiding a link is not access control.** The Admin link only appears for admins, but that is
  cosmetic. The check that matters runs on the server, from the session, on every request —
  including when a form is posted by hand to a server action.
- **A non-admin gets "not found", not "forbidden."** The admin area does not announce that it
  exists. There is an end-to-end test that asserts the 404.

Nobody can make themselves an admin. `role` is `input: false` in the auth config, so it cannot be
set when signing up (there is a test for exactly that attempt), and the app offers no way to change
it. An admin is promoted by hand in the database.

## What was checked

**Authentication.** Better Auth with email and password: 10-character minimum, 128 maximum, reset
tokens valid 30 minutes, all sessions revoked after a password reset, 14-day sessions refreshed
once a day, secure cookies in production. Rate limits in production: 10 sign-ins a minute, 5
sign-ups a minute, 3 password-reset requests every 5 minutes.

**Authorization on other people's data.** Every tracking, note and preference action takes the user
id from the session, never from the form. There is no action that accepts a user id as input, so
there is nothing to tamper with.

**Injection.** All queries go through Drizzle with bound parameters. The one place that builds SQL
by hand is the Explore search, which strips `%`, `_` and `\` from each word, caps at 8 words, and
binds every value. Checked by reading every `sql\`` template in the codebase.

**Cross-site scripting.** There is no `dangerouslySetInnerHTML` anywhere, and no `eval`. Every value
from a source is printed by React, which escapes it. Source text is stored as text, never as HTML:
the Hack2Skill adapter converts the About section's HTML to plain text before it is saved.

**Untrusted links.** Any URL that came from a source is passed through `safeHref()`, which allows
only `http:` and `https:` and returns `#` for anything else, so a `javascript:` URL in a listing
cannot become a working link. Applied on event cards, event pages, the Sources page and the
duplicate review.

**Secrets.** `.env` is in `.gitignore` and has never been copied to or from any machine. Secrets are
read only on the server (`lib/env.ts` is `server-only`). The Kaggle token goes in one header to
`api.kaggle.com` and is never stored or logged. The SMTP URL is redacted before the worker logs it.
No secret is sent to the browser: the only `NEXT_PUBLIC_` values are the map tile URL and its
attribution.

**Deployment mistakes.** `lib/env.ts` refuses to start a *deployed* server (production, and the URL
is not localhost) when `BETTER_AUTH_URL` is not https, or when the sign-up rate limit is still
raised for browser tests. It refuses a placeholder `BETTER_AUTH_SECRET` in production anywhere.
Running the production build on your own machine is unaffected.

**Headers.** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
strict-origin-when-cross-origin`, a `Permissions-Policy` that turns off camera and microphone,
`Strict-Transport-Security` for a year, and `X-Powered-By` removed.

## Content Security Policy, and its limit

`apps/web/proxy.ts` sets:

```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' blob: data: <map tile host>; font-src 'self'; connect-src 'self';
form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none';
upgrade-insecure-requests
```

This blocks scripts, styles, fonts and network calls from any other origin, stops the app being
framed, stops a `<base>` tag rewriting every relative link, and stops a form posting elsewhere.

**It does not block inline scripts, and that is a real gap.** The strict version needs a per-request
nonce on every `<script>` Next renders. That was built first and then removed, because on this
version of Next the nonce is not applied to statically prerendered pages — the sign-in and sign-up
pages among them — and `'strict-dynamic'` would then block every script on those pages, leaving
them blank. This was confirmed by loading the built app in Chrome and counting script tags with and
without a nonce. A policy that breaks sign-in is worse than one that is honest about its limits.

What keeps the inline risk low meanwhile is that nothing in this app ever turns source text into
HTML. Revisit when Next applies the nonce to prerendered pages, or make the auth pages dynamic and
measure the cost.

## Google sign-in

Off unless `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are both set; half a configuration stops
a deployed site from starting rather than showing a button that fails. Account linking is enabled
for Google alone, on the grounds that Google verifies the email address it reports. No other
provider is trusted for linking, because a provider that lets a user claim any address would let
someone take over an existing account by claiming its owner's email. The client secret is read on
the server only and never reaches the browser.

## Known gaps, in plain words

- **Inline scripts are allowed by the CSP**, as above.
- **No CSRF token of our own.** Server actions are protected by Next's own origin check and the
  session cookie is `SameSite=Lax`. That is the framework's standard protection; it has not been
  independently verified here.
- **No audit log of admin actions beyond duplicate decisions.** Merges, rejections and undos record
  who and when. Nothing else an admin does is recorded, because nothing else changes data yet.
- **Rate limiting is in the app, not in front of it.** A deployment should also have limits at the
  proxy or CDN, which this project does not configure.
- **No automated dependency scanning** is wired into the project. Run `pnpm audit` before deploying.
- **Email is not verified at sign-up** for email-and-password accounts (Google accounts arrive
  verified by Google). Anyone can register with an address they don't own. It
  matters less here because an account holds only preferences, but it is a gap.
- **This review was done by reading the code and testing behaviour, not by a third party.**
