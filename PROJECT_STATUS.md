# Project status

_Last updated: 2026-12-16_

## Milestones

| # | Milestone | Status |
| --- | --- | --- |
| 0 | Research and planning | Done (plan approved) |
| 1 | Project foundation | Done |
| 2 | User profiles and preferences | Done: awaiting your review on your PC |
| 3 | Discovery engine (first sources) | Done: awaiting your first live run on your PC |
| 4 | AI intelligence (extraction, classification, scoring) | Done: awaiting your first `pnpm enrich` on your PC |
| 5 | Location (places, radius matching, map) | Done: awaiting your review |
| 6 | Explorer and event pages | Done: awaiting your review |
| 7 | Tracking and personal dashboard | Done: awaiting your review |
| 8 | Notifications, digest email, deadlines calendar | Done: awaiting your review |
| 9 | Source expansion (Hack2Skill; eight candidates assessed and declined) | Done and approved |
| 10 | Admin and QA (admin dashboard, duplicate review, security, performance, deployment prep) | Done: awaiting your approval |
| — | UI redesign to Signal Grid (your Stitch design) | Done for all existing pages: awaiting your review |
| 3+ | Extra sources: CCF Deadlines (conferences) and Kaggle | Done: Kaggle awaiting your token |

## What works

**Milestone 1**
- Monorepo, Postgres + PostGIS in Docker (port 5433), schema v1, migrations, idempotent seed.
- Sign up, log in, log out, forgot and reset password, server-side session checks, user/admin roles.
- Landing page, app shell, Home dashboard, design tokens and components (`/design-system`).

**Milestone 3: discovery**
- Source checks done (see SOURCE_STATUS.md): **Unstop allowed and connected. Devpost and Devfolio not allowed**
  by their terms / robots.txt, so they are not connected.
- Unstop adapter reads open hackathons and competitions from its public listing endpoint, keeps AI/ML ones,
  and records deadlines (with honest "time not given"), prizes, fee (free/paid), team size, eligibility, city.
- Every raw listing is stored; re-runs update events and record changes (deadline moved, prize changed …).
- Possible duplicates are flagged for review, never merged automatically.
- Each run and each source's health are recorded.
- `pnpm discover` runs discovery now; `pnpm worker` runs it every 6 hours (India time).
- Home shows real data: matches by your topics and event types (soonest deadline first), recently discovered
  opportunities, live counts, and when the last sync happened.

**Milestone 10: admin, security, performance, deployment**

- **Admin dashboard** (admins only): what needs a person first — duplicates waiting, sources
  failing, emails that didn't send — then the catalogue, accounts, what AI read and what was
  rejected, and the last 15 discovery runs.
- **Duplicate review**: flagged pairs side by side with differing fields highlighted, and how many
  people have saved each. Merging hides one listing and redirects its page to the other; nothing is
  deleted, saves move across without overwriting anyone's own, and a merge can be undone.
  Every decision records who made it and when.
- **Security review** (`SECURITY.md`): role checks on the server for every admin page and action,
  a non-admin gets 404 rather than "forbidden", untrusted links filtered, a Content Security Policy,
  HSTS, and start-up guards that refuse a deployment over http, without a mail provider, with a
  placeholder secret, or with the test sign-up limit still raised. The review also lists what is
  still weak, including the CSP's inline-script gap and why the strict version was removed.
- **Performance** (`pnpm perf`): a repeatable benchmark against a synthetic database. It found two
  list scans inside the per-card loop costing about a million comparisons a request; grouping them
  into maps made Home, Explore and search **4–6× faster** at 100,000 events (452/469/725 ms →
  107/92/114 ms at p95). Everything stays under 210 ms at 250,000 events.
- **Deployment prep**: `/api/health`, a proper 404 page, and a deployment checklist in the README.

**Milestone 9: source expansion**

- Nine candidate sources assessed against robots.txt, terms and available APIs before a single request was made.
  One, **Hack2Skill**, allows this kind of access; eight do not, and each is recorded with the clause that rules it out
  (`SOURCE_STATUS.md`, and the `source` table so the app can show it).
- **Hack2Skill adapter**: their two public endpoints, every 6 hours, AI/ML listings only. It reads their robots.txt on
  every run and skips the ~480 events named there before asking for any of them.
- Their listing text is template placeholder ("Lorem ipsum") and their prizes are often "Coming Soon!", so the adapter
  drops placeholder text and reads the real write-up from the About section. Nothing is invented to fill a gap.
- A reusable **robots.txt reader** (`packages/adapters/src/robots.ts`): named-agent groups, longest-match-wins,
  wildcards and `$`, crawl-delay; an unreadable file means no rules, never a blanket ban.
- New **Sources** page: what we collect, how healthy each source is, and what we leave alone and why.

**Milestone 8: notifications**
- In-app notifications: strong new matches, tracked-deadline reminders (3 days by default), change alerts on
  tracked events; each once (dedupe keys); Notifications page with type filter and mark read; sidebar unread count.
- Daily email digest at the person's hour in their time zone, once a day, skipped when there's nothing to say.
  Real email through any SMTP account (e.g. Gmail app password); printed in the terminal without one.
- Deadlines page: month calendar + coming-up list; `.ics` download for Google Calendar / Outlook / Apple.
- Matching, tracking and formatting now live in `packages/catalog`, shared by the web app and the worker.
- `pnpm notify` runs it all now; the worker runs it every 15 minutes and after discovery.

**Milestone 7: tracking**
- Save on every card and event page; status menu (Interested, Saved, Registered, Participating, Completed,
  Skipped, Withdrawn); stop tracking; a private note on the event page.
- Saved page: status pills with counts, search over titles and notes, four sorts, closed events kept and marked.
- Home: tracking counts, upcoming tracked deadlines, changes to tracked events, recent activity; skipped and
  withdrawn events leave your matches. Sidebar shows how many you're actively tracking.
- Status history is recorded for each change (for activity now, reminders in Milestone 8).

**Milestone 6: Explore and event pages**
- Explore: search (title, organiser, description, AI summary), filters (where, format, kind, topics, closing soon,
  free, prize stated, fits my education, start dates), four sorts, pages of 12, list/map toggle, active-filter
  chips with one-click removal, filter sheet on phones. Filters live in the address.
- Event page: key facts, how it fits you, description, eligibility, every deadline, place + distances + small map,
  sources, AI-read facts with their quotes, listing quality, change history; clear page for unknown links.
- Card titles on Home and Explore, and map popups, open the event page.

**Milestone 5: location**
- A world city list (135,233 places from GeoNames) is loaded into the database once; no outside geocoding service.
- In-person and hybrid events are placed at their city after each discovery run. Tested on the real conference
  data: 39 of 40 placed, including venue names in the city field ("Riocentro" → Rio de Janeiro, with a note). The one
  it couldn't place ("Disney Springs, Buena Vista, FL") is left unplaced instead of guessed.
- City search for saved places (any town of 1,000+ people worldwide, old names too), replacing the 35-city list.
- Matching: online always counts; in-person only within a saved radius, with distance on the card
  ("120 km from Pune") and in the match score. Home says how many in-person matches are outside your radius.
- Map page: your places with their radius, pins for in-person matches, and the same list below.

**Milestone 4: AI intelligence**
- AI reads each open listing once (again only if its text changes): short summary, category and topics from our
  lists, and missing facts (format, fee, team size, eligibility, prize), each with a supporting quote.
- Checks drop anything not backed by the listing: quotes must be found in the text, summaries can't contain numbers
  the listing doesn't, and the source's own facts are never overwritten. Dropped claims are kept with reasons.
- Providers: **Ollama** on your PC (free, default model `qwen2.5:3b`, about 2 GB) or **Claude** (paid API), or none.
- `pnpm enrich` reads now; the worker reads after every discovery run and hourly.
- **Match score** with reasons ("Matches your topics: …", "Online, as you prefer") and cautions (eligibility,
  format) on every card, and a separate **quality score** with named gaps. Home ranks matches by score.
- Cards show the AI summary (labelled), and mark facts read by AI with `*`.

**Extra sources: CCF Deadlines and Kaggle**
- **CCF Deadlines** (MIT licence): upcoming AI conferences with abstract and paper deadlines converted from their
  own time zones (AoE = UTC−12). Tested live: 63 files read, 42 current editions stored, 0 errors.
- **Kaggle** (official API, your token): open competitions with entry, merger and final deadlines, cash rewards,
  team size. Off until you add `KAGGLE_API_TOKEN` to `.env`.
- Community-listed events show **"Listed on …"** instead of "Verified", and their button goes to the official site.
- Home's deadline line now shows the next deadline that matters (registration, abstract or paper), with its
  name. Conferences whose paper deadline has passed drop off Home.
- The worker checks hourly and runs each source at its own pace (6 h / 12 h / 24 h).

**UI redesign (Signal Grid)**
- Landing, sign in, sign up, password reset, onboarding, Home, Settings and `/design-system` follow your Stitch
  design: cream dotted background, coral and mint colours, sticker cards and buttons, Rubik / Plus Jakarta Sans /
  Spline Sans Mono.
- Mobile: the sidebar becomes a menu drawer.
- Settings is now one page of sections (Profile, Locations, Interests, Notifications), each saved separately.
- The Stitch files are kept in `docs/design/stitch/` for the screens still to build.
- See ARCHITECTURE.md, "Where the build differs from the mock-ups", for what was left out on purpose.

**Milestone 2**
- 5-step onboarding after sign-up (about you, topics, kinds of events and formats, locations, notifications).
  Every step can be skipped and changed later.
- Settings with Profile, Locations, Interests and Notifications sections.
- Up to 5 locations, each with its own radius (default 250 km), chosen from a city list or the browser's location.
- Home shows the saved topics and locations, or a "Finish setting up" banner.
- No database migration was needed: the Milestone 1 schema already had these tables.

## Testing status

Results from the build workspace (Ubuntu, Node 22, Postgres 16 + PostGIS 3.4) on 2026-12-16:

| Suite | Result |
| --- | --- |
| `pnpm typecheck` / `pnpm build` | Pass (6 packages) |
| Milestone 5 additions | core +11 (place names, aliases, countries incl. "UK" and "China / Online", choosing between same-named places, state codes, venue fallback, distance, reach rule, distance in match score); worker +3 (placing events with the real city list: venues, old names, online skipped, re-placed only when the city changes, list loaded once); web: city search (+1), radius filtering with PostGIS distances (+1); e2e +2 (made-up city refused, Map page) |
| `packages/ai` | 8 / 8: Ollama request shape (schema in `format`, temperature 0), clear errors for "not running" and "model not downloaded", wrong-shape output refused, `:latest` tag handling; Claude forced tool call, key and credit errors; provider choice from `.env` |
| `packages/core` | 44 / 44 (11 added in Milestone 5). AI checks (7): quoted facts kept, invented quote dropped, source facts never overwritten, summary with an invented number dropped, prize must match its quote and have a currency, taxonomy only, quote matching tolerant of case and spacing. Scores (5): quality gaps, location and conference prize rules, match reasons and ranking, eligibility caution, neutral score with no preferences. Earlier (21): time zones (AoE, UTC±N, PT, IANA, TBD), conference date ranges, HTML to text, dedupe keys, date-only detection, topic tags (incl. "500 ml" is not ML), duplicate scoring (same event vs next edition vs unrelated), field and deadline change detection |
| `packages/adapters` | 27 / 27. CCF Deadlines (6) against **real YAML files from the repository**: AoE conversion, rounds, multi-city editions, past editions skipped, allow-list. Kaggle (7) against SDK-shaped test data: rewards, skips, token only in the header, legacy keys. Unstop (14) against **real Unstop listings recorded on 2026-12-16**: online and in-person mapping, deadlines and time zones, AI-only filter, status re-check, unknown prize, broken shape refused, links forced to unstop.com, allowed-path enforcement, User-Agent and pacing, retries with Retry-After, no retry on 404, paging without duplicates |
| `apps/worker` | 17 / 17 (3 added in Milestone 5). AI reading (4) into a real database with a stand-in model: checked results stored, same text not read twice, changed text read again, ended events skipped, per-run limit, setup problem stops the run, failed reading retried at most 3 times. Discovery (10) end to end (incl. Kaggle refused without a token, CCF stored as unverified) into a real database: create, idempotent re-run, deadline and prize change recorded, duplicate flagged not merged, one broken listing → partial run, unreachable source → failed run and health updated, disabled source refused |
| `packages/db` | 8 / 8 |
| `apps/web` | 57 / 57 (7 added in Milestone 7, 11 in Milestone 6; auth 13, preferences 16, dashboard and formatting 9: ranking by match score with reasons, AI facts fill gaps only and are flagged, failed readings never shown, paper deadlines, closed conferences) |
| Playwright e2e (desktop + mobile) | 28 / 28 |
| Milestone 8 additions | catalog 9 (new matches once and only after sign-up, deadline reminders once and again when moved, change alerts only for important fields after tracking began, nothing for skipped events, privacy and mark read; digest at the local hour, once a day, empty days skipped, opt-out respected, HTML escaped, retry after a failed send); mail 3 (SMTP used when set, console in dev, refused in production, password redacted); web +3 calendar (month grid, months, .ics format); e2e +2 (pages, .ics signed in and refused signed out) |
| Milestone 7 additions | web +7: status changes recorded once, privacy between users, counts, notes (tracked only, trimmed, capped), unknown events and statuses refused, skipped events leave matches, upcoming deadlines of active tracked events only. e2e +2: save from Explore → change status on Saved → note on the event page → stop tracking |
| Milestone 6 additions | web +11: address parsing (bad values dropped, round trip), every filter, reach rule, map counts, filter chips, all four sorts, paging past the end; search across title/organiser/description/AI summary with every word required; event page deadlines, closed reason, unknown ids. e2e +2: filters update the address, bad values ignored, not-found page |

**AI not run against a real model yet.** My workspace can't download Ollama or a model, and has no Claude API key,
so AI was tested with stand-in models that return fixed answers. The real request formats follow Ollama's and
Anthropic's documented APIs. Please run `ollama pull qwen2.5:3b` and `pnpm enrich` on your PC and share the summary line.

**Live checks:** CCF Deadlines ran live here against GitHub's raw files: 63 files, 42 current editions, 0 errors
(the one GitHub listing call is blocked in my workspace, so that call was served from a fresh clone of the repo).
Kaggle needs your token, so it hasn't run live yet.

**Not verified yet:** a live run against unstop.com. My build workspace's network can't reach unstop.com. On my
side the live code path was exercised only up to the network (it fails cleanly with "Could not reach unstop.com").
Please run `pnpm discover` on your PC and share the summary line.

## Known gaps and decisions

- Discovery: Home's matches don't use distance yet (Milestone 5), so in-person events anywhere can appear.
  Listings removed from Unstop aren't marked closed yet; they drop off once their deadline passes.
- Topic tags: keyword rules from the source, plus topics the AI reading adds (shown together).
- A small local model is weaker than Claude: expect some summaries or facts to be dropped by the checks. That's by
  design; nothing unchecked is shown. Switch with `OLLAMA_MODEL` or `AI_PROVIDER=anthropic`.
- Events are placed at their city's centre, not the venue. Good enough for a radius in km.
- The map's tiles couldn't load in my workspace (the tile server is blocked here), so I checked the circles,
  pins, popups and credits on a blank background. They will load normally on your PC.

- "Use my current location" needs the browser's permission, and works on `localhost` or `https` only.
- Email digest and in-app notification settings are saved now, but nothing is sent until Milestone 8.
- Password-reset emails print to the dev console until Milestone 8.
- The sign-up rate limit (5/min) can be raised only through `AUTH_SIGNUP_LIMIT_PER_MINUTE`, which only the
  e2e test server sets.
- AI provider (decided at Milestone 4): Ollama locally by default (free); Claude available through the paid API.
- Dribbble scraping was declined because its terms prohibit it (see `SOURCE_STATUS.md`).

## Known bugs

None found so far.
