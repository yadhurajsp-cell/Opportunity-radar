# AI Opportunity Radar

A personalised discovery platform for AI/ML hackathons, conferences, workshops and other opportunities.
This repository is being built milestone by milestone. See `PROJECT_STATUS.md` for what works today.

## What you need

- **Node.js 20.9 or newer** (`node -v`)
- **pnpm** – after Node is installed, run `corepack enable` once. Corepack ships with Node and installs the pnpm version pinned in `package.json`.
- **Docker Desktop**, running (`docker --version`)

## First-time setup (Windows, PowerShell)

Run these from the project folder, `E:\hackathon finder`:

```powershell
corepack enable                # once per machine: makes `pnpm` available
pnpm install                   # installs all packages
copy .env.example .env         # creates your local settings file
```

Open `.env` and replace `BETTER_AUTH_SECRET` with a random value. This command prints one:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Then start the database and create the tables:

```powershell
pnpm db:up                     # starts Postgres + PostGIS in Docker (port 5433)
pnpm db:setup                  # applies migrations, then adds categories, topics and sources
```

The database listens on port **5433**, not the usual 5432, so it won't clash with a PostgreSQL already installed
on Windows. If 5433 is also taken, change the left side of `"5433:5432"` in `docker-compose.yml` and the port in
both URLs in `.env`.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Runs the app at http://localhost:3000 with live reload |
| `pnpm discover` | Fetches listings from every enabled source **now** and prints a summary (`pnpm discover unstop`, `pnpm discover ccf-deadlines` or `pnpm discover kaggle` for one source) |
| `pnpm enrich` | Reads up to 25 listings with the AI model **now** (summary, category, topics, missing facts). `pnpm enrich 100` for more |
| `pnpm db:seed` | Applies pending migrations, then loads categories, topics, sources and (once) the world city list |
| `pnpm notify` | Creates notifications now and sends any digest that is due |
| `pnpm once` | Runs one full worker cycle and exits: sources that are due, the map, AI reading, notifications and digests. This is what the scheduled job runs when the worker cannot stay running |
| `pnpm worker` | Runs the background worker until you stop it with Ctrl + C: checks hourly and refreshes Unstop every 6 h, Hack2Skill and Kaggle every 12 h, conferences every 24 h |
| `pnpm db:up` / `pnpm db:down` | Starts / stops the database container (your data is kept) |
| `pnpm test` | Database and auth tests, against the separate `radar_test` database |
| `pnpm test:e2e` | Browser tests (see below) |
| `pnpm typecheck` | TypeScript checks across the repo |
| `pnpm build` | Production build of the web app |
| `pnpm db:generate` | After changing `packages/db/src/schema`, creates a new migration file |
| `pnpm db:migrate` | Applies pending migrations (`pnpm db:seed` also does this first) |

### Browser tests

The first time, download Playwright's browser:

```powershell
pnpm --filter @radar/web exec playwright install chromium
```

Then run `pnpm build` and `pnpm test:e2e`. The tests start the built app on port 3100 and use your dev database.
They run on a desktop and a phone-sized screen. They create many accounts quickly, so the test server raises the
sign-up limit (`AUTH_SIGNUP_LIMIT_PER_MINUTE`, normally 5 per minute). Don't set that variable for real use.

## Getting real opportunities

After `pnpm db:setup`, run in a second terminal:

```powershell
pnpm discover
```

It reads three sources and prints one summary line for each, like
`unstop: succeeded. fetched …, new …, updated …, unchanged …, skipped …, failed …`:

- **Unstop**: open hackathons and competitions, keeping the ones about AI/ML.
- **Hack2Skill**: open hackathons, challenges and workshops about AI/ML, from the public endpoints their own pages use.
- **CCF Deadlines**: upcoming AI conferences (NeurIPS, CVPR, ACL …) and their paper deadlines, from an open
  MIT-licensed list. Shown as "Listed on CCF Deadlines" because it's community-maintained.
- **Kaggle**: open competitions, **only after you add your free token** (below). Without it, Kaggle is skipped.

Refresh Home to see them. Running it again only updates what changed. To keep listings fresh automatically, leave
`pnpm worker` running.

### Adding Kaggle

1. Sign in at kaggle.com, open **Settings**, find **API**, and click **Create New Token**. Copy the token
   (it starts with `KGAT_`).
2. Open `.env` and add a line: `KAGGLE_API_TOKEN=` followed by your token. Don't share it or commit it.
3. Run `pnpm discover kaggle`.

If you already have an older `kaggle.json`, you can put its two values in `KAGGLE_USERNAME` and `KAGGLE_KEY` instead.

Devpost and Devfolio are not connected: their terms don't allow it. See `SOURCE_STATUS.md`.

## AI reading (free, on your PC)

After discovery, an AI model reads each listing once to write a short summary, pick its category and topics from
the app's own lists, and fill in facts the source left out (format, fee, team size, eligibility, prize). By default
it uses **Ollama**, which runs on your own PC, costs nothing and sends nothing anywhere.

1. Install Ollama from https://ollama.com (if it isn't installed already) and make sure it's running.
2. Download the default model, about 2 GB:
   ```powershell
   ollama pull qwen2.5:3b
   ```
3. Read listings now:
   ```powershell
   pnpm enrich
   ```
   It prints one line per listing and a summary like `AI (ollama qwen2.5:3b): read 25, succeeded 25, …`.
   On a laptop CPU each listing can take 10–60 seconds; `pnpm worker` keeps going in the background.

How it stays honest:
- Every fact must come with a quote that really appears in the listing, or it's dropped.
- A summary that mentions a number the listing doesn't contain is dropped.
- The source's own facts are never overwritten. On cards, facts read by AI are marked with `*`.
- What was dropped, and why, is kept in the `event_enrichment` table for review.

Other options, set in `.env`:
- A different local model: `OLLAMA_MODEL=llama3.2:3b` (any model from `ollama list`).
- Claude, which is more accurate but paid per use: `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY=…` from
  console.anthropic.com. The Claude API has no free tier.
- No AI at all: `AI_PROVIDER=none`. Matching still works, using keyword topics.

## Explore and event pages

**Explore** (sidebar) searches and filters every open opportunity:
- Search words match the title, organiser, description and AI summary (all words must match).
- Filters: where (within your places + online, or anywhere), format, kind of event, topics, closing in 7 days,
  free, prize stated, fits my education, and event start dates. "Use my interests" fills in your topics and kinds.
- Sort by best match, nearest deadline, closest, or recently discovered. 12 per page. List or map view.
- Filters live in the page address, so a filtered view can be bookmarked or shared with yourself.
- On a phone, filters open as a sheet from the "Filters" button.

Click any title to open its **event page**: key facts, how it fits you, the full description, eligibility, every
deadline (past ones crossed out), the place with distances from your saved places, a small map, and **where each
fact comes from**: the source, what AI read from the description (with the quote), listing quality, and what
changed since it was first found.

## Tracking (Saved)

Press **Save** on any card or event page to track it. The button then becomes a status menu: Interested, Saved,
Registered, Participating, Completed, Skipped or Withdrawn; the × stops tracking. On the event page you can add a
private note (team mates, ideas) that only you see.

- **Saved** (sidebar, with a count of what you're actively tracking) lists everything you track, closed events
  included, with status pills and counts, search (titles and your notes) and sorting.
- **Home** shows your tracking counts, the next deadlines of what you track, source changes to tracked events
  (like a deadline extension), and your recent activity.
- Events you mark **Skipped** or **Withdrawn** drop out of your Home matches. Everyone's tracking is private.

## Notifications, the daily email and Deadlines

- **Notifications** (sidebar, with an unread count): strong new matches found after you signed up (at most 5 per
  run), reminders for deadlines of events you track (3 days ahead by default; change it in Settings), and alerts
  when a tracked event changes (deadline moved, venue, prize…). Each is sent once; a moved deadline gets a new
  reminder. Filter by type, mark one or all read.
- **Daily email digest** at your chosen hour in your time zone (09:00 by default): new notifications from the last
  day plus this week's tracked deadlines. Sent once a day, later that day if the worker was off at that hour, and
  not at all on days with nothing to say. Turn it off or change the hour in Settings → Notifications.
- **Deadlines** (sidebar): a month calendar and a "coming up" list of your tracked deadlines and start dates, plus
  **Add to your calendar (.ics)** for Google Calendar, Outlook or Apple Calendar.
- The worker makes notifications every 15 minutes and after each discovery run. `pnpm notify` does it now.

### Sending real email

Without settings, emails are printed in the terminal (fine for trying it out). To send them, add to `.env`:
```
SMTP_URL=smtps://your.name%40gmail.com:your-app-password@smtp.gmail.com:465
MAIL_FROM=AI Opportunity Radar <your.name@gmail.com>
```
For Gmail, use an **app password** (Google Account → Security → 2-Step Verification → App passwords), not your
normal password. Any other SMTP provider works the same way. Write `@` in the user name as `%40`.

## Places and the map

`pnpm db:seed` loads a list of 135,233 world cities once (about 8 seconds, from GeoNames via the all-the-cities
package). It's used for two things, both on your own machine with nothing sent to an outside service:
- **Placing events:** after each discovery run, in-person and hybrid events are placed at their city's centre.
  `pnpm discover` prints a line like `Map: 34 placed, 2 not found, …`. Anything it can't place keeps a note saying why.
- **Searching for your places:** in Settings → Locations, start typing any town of 1,000+ people worldwide
  (old names like Bangalore or Gurgaon work too) and pick it from the suggestions.

Matching then works like this: **online and hybrid events always count; in-person events count only within the
radius of one of your saved places.** If you haven't saved a place, in-person events don't count as matches, and
Home tells you how many you're missing. Cards say how far an event is ("120 km from Pune").

The **Map** page (sidebar) shows your places with their radius and pins for in-person matches, with the same list
underneath. Map tiles come from OpenStreetMap; to use another provider, set `NEXT_PUBLIC_MAP_TILE_URL` in `.env`.

## Trying the features

1. Open http://localhost:3000 and choose **Create your free account**.
2. After signing up you go through a **5-step setup**: about you, topics, kinds of events, locations,
   notifications. Every step can be skipped. You land on **Home**, which shows opportunities matching your
   topics (after `pnpm discover` has run), the most recently discovered ones, and your saved radar.
   Matches are ranked by a **match score** (shown as "% match"), and each card says **why** it matches and
   anything to check, such as eligibility or format.
3. **Settings** (sidebar) has four sections, Profile, Locations, Interests and Notifications, to change any choice later.
   You can save up to 5 locations, each with its own radius (1–5000 km, default 250).
   **Use my current location** asks your browser for permission and stores the position rounded to about 1 km.
4. **Sign out** sits at the bottom of the sidebar (in the menu on phones).
5. **Password reset:** no email service is connected yet (Milestone 8). In development, the reset email,
   including its link, is printed in the terminal running `pnpm dev`, after the line `[dev mail]`.
   In production the app refuses to send instead, so links are never written to logs.
6. **Design system:** while signed in, open http://localhost:3000/design-system.

### Making an account an admin

Nobody can sign up as an admin. To promote your own account during development:

```powershell
docker exec -it radar-db psql -U radar -d radar
```

Then, at the `radar=#` prompt, type the line below with your email, press Enter, and type `\q` to leave:

```sql
update "user" set role = 'admin' where email = 'you@example.com';
```

The Admin link appears in the sidebar after the next page load. The Admin pages themselves arrive in Milestone 10.

### Where the opportunities come from

The **Sources** page in the sidebar lists every site we assessed: the ones we collect from, with how recently each ran
and how many events it has contributed, and the ones we deliberately leave alone, each with the clause in its terms or
robots.txt that rules it out. `SOURCE_STATUS.md` holds the full assessments.

## Project layout

```
apps/web/          Next.js app (pages, API routes, auth)
apps/worker/       Background worker: discovery and AI-reading schedules, `discover` and `enrich` commands
packages/db/       Database schema, migrations, seed data, test helpers
packages/core/     Pure logic: text and dates, topic tags, duplicates, changes, AI-output checks, scores, place matching
packages/ai/       AI providers (Ollama, Claude) and the listing-reading prompt
packages/catalog/  Shared by web and worker: event cards and matching, tracking, notifications, the digest
packages/mail/     Sending email (SMTP, or the console in development)
packages/adapters/ One folder per source (Unstop, Hack2Skill, CCF Deadlines, Kaggle), the polite HTTP client
                  and the robots.txt reader
docker/initdb/     Runs once when the database container is first created
docs/design/       Your Stitch design (Signal Grid) and screen mock-ups, the UI reference
```

More detail is in `ARCHITECTURE.md`. Source access decisions are in `SOURCE_STATUS.md`.

## Signing in with Google

Off until you add credentials. With them, a "Continue with Google" button appears above the email
form on sign-in and sign-up; without them it is not rendered at all, so there is never a button
that leads nowhere.

**1. Google Cloud Console** (console.cloud.google.com) → create a project, then
**APIs & Services → OAuth consent screen**. Choose **External**, fill in the app name, your
support email and a developer email. While it stays in **Testing** only addresses you list under
**Test users** can sign in — fine for yourself; publish it when you want anyone to.

**2. APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
application**. Add these exactly:

| Field | Value |
| --- | --- |
| Authorised JavaScript origins | `https://your-site.vercel.app` |
| Authorised redirect URI | `https://your-site.vercel.app/api/auth/callback/google` |

For local development add `http://localhost:3000` and
`http://localhost:3000/api/auth/callback/google` as well. The redirect URI must match
character for character — a trailing slash or `http` instead of `https` gets it rejected.

**3. Set both variables** in Vercel (and in `.env` locally):

```
GOOGLE_CLIENT_ID=....apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=....
```

Redeploy. Setting only one of the two stops a deployed site from starting, on purpose: a button
that appears and then fails after the person has already been sent to Google is worse than no
button.

**Existing accounts are linked, not duplicated.** Someone who signed up with a password and later
uses Google with the same address gets their own account back, because Google verifies the
address itself. A provider that did not verify addresses is not trusted for this, since anyone
able to claim an address could walk into the account.

Google users arrive with no preferences set, so Home invites them to finish setup, exactly as it
does after an email sign-up.

## Admin

Admins see an extra **Admin** link in the sidebar, with two pages:

- **Admin** — what needs a person right now (duplicates waiting, sources failing, emails that
  didn't send), then counts for the catalogue, accounts and sending, what AI read and what was
  rejected, and the last 15 discovery runs.
- **Duplicate review** — listings the discovery run thinks are the same opportunity, side by side
  with the fields that differ highlighted. Nothing is ever merged automatically.

Merging keeps one listing and hides the other. **Nothing is deleted:** the hidden event keeps every
field it had, its page redirects to the one that was kept, and the merge can be undone. Saves and
notes move across, except where someone had saved both — then their own entry on the kept event
wins. Undoing brings the listing back but does not move those saves a second time.

There is no way to make yourself an admin, by design. Promote an account by hand:

```sql
UPDATE "user" SET role = 'admin' WHERE email = 'you@example.com';
```

Sign out and in again for the change to take effect.

## Checking performance

```
pnpm perf                                  # 5,000 events
PERF_EVENTS=100000 PERF_RUNS=40 pnpm perf  # a heavier run
```

This builds a **separate** database (`<your database>_perf`), fills it with synthetic listings,
times the real queries the pages use, and prints p50/p95. Your own data is never touched, and the
synthetic listings never appear anywhere in the app.

Measured here on 2026-12-17 (2 cores, Postgres 16, p95 over 30–40 runs):

| Query | 5,000 events | 100,000 events | 250,000 events |
| --- | --- | --- | --- |
| Home dashboard | 295 ms | 107 ms | 115 ms |
| Explore, no filters | 95 ms | 92 ms | 108 ms |
| Explore search | 128 ms | 114 ms | 206 ms |
| Saved | 22 ms | 12 ms | 10 ms |

The 100,000-event column was **452 / 469 / 725 ms** before this milestone. Profiling showed the
time was not in the database — the SQL runs in about 13 ms at that size — but in two list scans
inside the per-card loop, which cost roughly a million comparisons a request. Grouping them into
maps once made those three queries 4–6× faster. The numbers above are after that fix.

## Deployment

Three routes are set up and ready. `SECURITY.md` records the security review, including what is
still weak. Either way you need the same things first:

1. **A mail provider.** `SMTP_URL` and `MAIL_FROM`. Without them the app refuses to start on a
   deployed host, because password resets would fail silently and people would be locked out.
2. **A new `BETTER_AUTH_SECRET`** — `openssl rand -base64 48`. It refuses a placeholder.
3. **An https address.** It refuses plain http anywhere but localhost; the sign-in cookie would
   otherwise travel in the clear.
4. **Postgres 16 with PostGIS and pg_trgm.** Migration `0000` creates both extensions, so the
   database user needs permission to do that.
5. `pnpm audit` and `pnpm test` before you push.

**The worker is not optional**: without it nothing is ever discovered, enriched, geocoded or
emailed. On Routes B and C it runs as its own always-on process. On Route A, which has nowhere to
keep a process running, it becomes a scheduled job instead — same work, on a timer.

### Route A — Vercel + Neon + GitHub Actions (free)

Free, with one real change: **the worker stops being a process and becomes a scheduled job.**
Vercel cannot keep anything running, so `pnpm once` — one full cycle, then exit — runs on a
GitHub Actions schedule instead. It does the same work `pnpm worker` does when its timers fire.

What this costs you, honestly: notifications and new listings arrive on the schedule rather than
continuously, and if the schedule stops, nothing tells you. Check the Admin page now and then.

**1. Push the repo to GitHub.** Private is fine; see the note on minutes below.

**2. Create the database on Neon** (neon.tech, free, no card). Then in their SQL editor:

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
```

Migration `0000` also creates them, but doing it here first tells you straight away whether your
plan allows it. Copy the **pooled** connection string — the host containing `-pooler`. The app
detects it and turns off prepared statements, which a transaction-mode pooler cannot keep.

**3. Apply the schema.** In GitHub, Settings → Secrets and variables → Actions, add
`DATABASE_URL`, then run the **Migrate database** workflow from the Actions tab. Seed it once
from your own machine, with the same URL:

```
DATABASE_URL="<your neon pooled url>" pnpm db:seed
```

**4. Deploy on Vercel.** Import the repo; it detects Next.js. Set the root directory to
`apps/web`. Add these environment variables:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | the Neon pooled connection string |
| `BETTER_AUTH_SECRET` | `openssl rand -base64 48` |
| `BETTER_AUTH_URL` | your Vercel address, e.g. `https://radar.vercel.app` |
| `APP_URL` | the same address |
| `SMTP_URL`, `MAIL_FROM` | your mail provider |

The first deploy gives you the address; set `BETTER_AUTH_URL` and `APP_URL` to it and redeploy.
Until they are right, sign-in will not work, because the cookie is bound to that address.

**5. Turn on the worker.** Add the same values as GitHub Actions secrets (`DATABASE_URL`,
`APP_URL`, `SMTP_URL`, `MAIL_FROM`, and optionally `KAGGLE_USERNAME`, `KAGGLE_KEY`,
`AI_PROVIDER`, `ANTHROPIC_API_KEY`, `RADAR_USER_AGENT`). Then open the Actions tab, choose
**Radar worker**, and press **Run workflow** to check it before trusting the schedule.

**About Actions minutes.** The workflow runs every two hours. On a private repository GitHub Free
includes 2,000 Actions minutes a month; at roughly 2 minutes a run that is about 700 a month,
with room to spare. Hourly would be about 1,400 — close enough to the limit to be uncomfortable.
On a **public** repository standard runners are free and unlimited, so hourly is fine; change the
`cron` line in `.github/workflows/worker.yml` to `0 * * * *`.

**Limits worth knowing.** Neon's free plan is 1 GB and scales to zero after 5 minutes idle, so
the first request after a quiet spell is slow. Vercel's Hobby plan is for non-commercial use.
Neither is a problem for a student project; both would be if this became a business.

### Route B — Render (managed, about $20/month)

`render.yaml` describes all three services. Push the repo to GitHub, then in Render choose
**New → Blueprint** and point it at this repository. Render creates the web service, the worker
and the database, and prompts you for the values it will not invent (`sync: false` in the file):
`BETTER_AUTH_URL`, `SMTP_URL`, `MAIL_FROM`, `APP_URL`, and the optional Kaggle and AI keys.
`BETTER_AUTH_SECRET` it generates itself.

Costs at the plans in the file: $7 web + $7 worker + $6 database. The region is `singapore`, the
closest Render offers to India; change it on all three together or they cannot reach each other.

Migrations run as the web service's `preDeployCommand` (`node migrate.mjs`) before the new
version takes traffic. If a migration fails the deploy stops and the previous version keeps
serving. After the first deploy, seed the categories, topics and source list once. Open a shell
on the **worker** service in the Render dashboard — not the web one, whose image holds only the
built server — and run:

```
cd /app/apps/worker && ./node_modules/.bin/tsx ../../packages/db/src/seed.ts
```

There is no usable free tier for this app: Render's workers are paid-only, its free Postgres
expires after 30 days, and a free web service sleeps after 15 minutes.

### Route C — one server with Docker Compose (about $5–10/month)

Cheaper, no cold starts, and the database is identical to the one you run locally. You take on
updates, backups and the server itself.

On a fresh Ubuntu box with Docker installed, and your domain's A record already pointing at it:

```
git clone <your repo> radar && cd radar
cp .env.production.example .env.production   # then fill it in
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

The first start builds both images, applies the migrations and brings everything up. Then seed
the categories, topics and source list once:

```
docker compose -f docker-compose.prod.yml --env-file .env.production \
  exec worker ./node_modules/.bin/tsx ../../packages/db/src/seed.ts
```

Caddy requests and renews a real HTTPS certificate for your domain automatically — no certbot,
nothing to remember. Migrations run in a one-shot `migrate` service that must succeed before the
app or worker start, so the code never meets a schema it does not match.

Only Caddy publishes ports. The database has no `ports:` entry at all, so it cannot be reached
from the internet. To connect from your laptop, tunnel over SSH instead:

```
ssh -L 5433:localhost:5432 you@your-server
```

To update: `git pull`, then the same `up -d --build` command. To see what is happening:
`docker compose -f docker-compose.prod.yml logs -f worker`.

**Back up the database.** Everything that cannot be re-fetched lives there — accounts,
preferences, saves, notes and review decisions. The listings themselves can be rediscovered.

```
docker compose -f docker-compose.prod.yml exec db pg_dump -U radar radar | gzip > radar-$(date +%F).sql.gz
```

### After any route

- **Health check:** `GET /api/health` returns `{"status":"ok"}`, or 503 when the database does not
  answer. It reveals nothing else, so it is safe to point an uptime monitor at it.
- **Promote yourself to admin** with the SQL in the Admin section above, then sign out and in.
- **Watch the worker**, not just the website. The site can look perfectly healthy while the worker
  is dead and the catalogue is quietly going stale. The Admin page shows the last run of each
  source, which is the quickest way to notice.

### What has not been verified

The Dockerfiles and the deployment files were written and checked as far as this environment
allows, but **the Docker images have never been built**: this workspace cannot reach Docker Hub, so
`docker build` could not run. What was verified instead:

- The Next.js standalone output runs exactly as the image invokes it (`node apps/web/server.js`),
  serving pages, static chunks, the icon and `/api/health`, with the CSP header present.
- The bundled migration runner applies all 8 migrations to an empty database from a bare Node
  process with no `node_modules`, creating 30 tables plus PostGIS and pg_trgm, and is safe to run
  twice.
- The worker starts from its local `tsx` binary without pnpm, which is how the container runs it,
  and the seed command above runs the same way.
- `pnpm once` was run end to end against a real database: it asked each due source, placed 12
  events on the map, and sent notifications and digests, finishing in 35 seconds. The two sources
  that failed were blocked by the sandbox's network, not by the code.
- Both build modes were checked: without `BUILD_STANDALONE` no standalone directory is produced
  (what Vercel needs), with it the standalone server appears (what Docker needs).
- `docker compose -f docker-compose.prod.yml config` validates, resolves correctly, and refuses
  with a clear message when a required secret is missing.
- `render.yaml` was checked field by field against Render's current blueprint specification.
- Both GitHub Actions workflows parse, and every script they call exists.

Not verified, because they need accounts I do not have: the Vercel build itself, Neon's PostGIS
on the free plan (their documentation lists it; one public support thread reports it missing, so
check it at step 2 before going further), and the Actions workflows running on GitHub's runners.

Expect to fix something small on the first build anyway — that is normal, and the first
`docker build` on your machine will tell you quickly.
