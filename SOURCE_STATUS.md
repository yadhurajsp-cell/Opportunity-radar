# Source status

_Last checked: 2026-12-17_

A source is enabled only when:
1. its terms of service and robots.txt allow the access method,
2. its adapter is implemented, and
3. the adapter's tests pass.

The decision for each source is stored in the database by `pnpm db:seed` (table `source`: `access_status`,
`access_notes`, `enabled`), and only adapters listed in `packages/adapters/src/index.ts` can run.

| Source | Access method | Terms / robots.txt | Adapter | Enabled | Last successful run | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **Unstop** | Public JSON listing that Unstop's own hackathon page loads: `GET /api/public/opportunity/search-result?opportunity=…&oppstatus=open` | **Allowed.** robots.txt allows `/api/public/*` for all agents (the rest of `/api/` is disallowed and never requested). The terms of use (`/legal/terms-of-use`) have no clause on scraping, crawling or automated access. | Done (`packages/adapters/src/unstop`) | Yes | Not yet run on your PC (see `discovery_run` and `source.last_success_at`) | Reads hackathons and competitions. Keeps only listings that mention AI/ML. |
| **CCF Deadlines** (AI conferences) | Open data on GitHub: one GitHub API call lists `conference/AI/*.yml` in `ccfddl/ccf-deadlines`, then each file is read from `raw.githubusercontent.com` | **Allowed.** The repository is published under the **MIT licence**, which permits copying and reuse with attribution. GitHub's public API is used within its unauthenticated limit (2 calls of 60 per hour), and raw file downloads are normal use. | Done (`packages/adapters/src/ccf`) | Yes | Tested live here on 2026-12-16 (63 files read, 42 current editions) | Community-maintained, so shown as **"Listed on CCF Deadlines"**, not "Verified". The main button goes to the conference's own site. |
| **Kaggle** (competitions) | Kaggle's **official API** (`ListCompetitions`, the endpoint its own `kaggle` CLI uses), with your own free token | **Allowed through the API, with limits.** The Terms of Use forbid crawling, scraping or spidering pages, and copying or storing "any significant portion" of Kaggle content. They don't mention the API, which Kaggle offers for programmatic use. So: no page scraping, and only listing facts are stored (title, dates, reward, team size, link, one-line summary). No rules text, data or leaderboards. | Done (`packages/adapters/src/kaggle`) | Yes, **once you add a token** | Not yet run (needs your token) | Off until `KAGGLE_API_TOKEN` (or `KAGGLE_USERNAME` + `KAGGLE_KEY`) is in `.env`. |
| **Hack2Skill** | Public JSON endpoints that their own pages call: `GET /api/v1/innovator/public/event/list` for the listing and `GET /api/v1/event/<slug>/event-details` for each event | **Allowed.** robots.txt says `Allow: /` and `Allow: /event/`, and does not disallow `/api/` (checked 2026-12-17). It also names ~480 individual `/event/<slug>` paths plus the dashboards, `/staff/`, `/admin/`, `/legacy/` and `/event/preview/`; the adapter reads that file on every run and skips every event it names. They publish **no site-wide terms of use** — only a privacy policy and a cookie policy; `/terms-and-conditions` returns an empty page. | Done (`packages/adapters/src/hack2skill`) | Yes | Listing and details recorded live on 2026-12-17 (86 events) | Keeps only listings that mention AI/ML, and only those still open. |
| **Devpost** | Undocumented `/api/hackathons` JSON | **Not allowed.** robots.txt allows all paths, but the Terms of Service section 4 forbid automated access, scraping, crawling and spidering. Section 7(A) forbids copying Devpost content without written consent. | Not built | No | Never | Needs Devpost's written permission (or an official feed). |
| **Devfolio** | Public listing pages | **Not allowed.** The terms of use don't mention automated access, but robots.txt says AI training crawlers and *bulk data collectors* are not allowed. This app collects listings in bulk. | Not built | No | Never | Needs Devfolio's permission. |

## How every adapter behaves

- **Identifies itself** with the same honest User-Agent (below) and refuses any URL outside its allow-list before
  sending a request.
- **Runs at its own pace** when the worker is running: the worker checks every hour and starts a source only when
  it is due. Unstop every 6 hours, Kaggle every 12, conferences every 24. A failed source is retried at the next check.
- **Never guesses** a fact the source didn't give. It stays empty and shows as "not stated".

## How the CCF Deadlines adapter behaves

- One event per conference **edition** (e.g. "CVPR 2027"), in the Conferences category. Past editions are skipped.
- **Deadlines** are converted from the conference's own time zone. "AoE" (Anywhere on Earth) is UTC−12, so a
  23:59 AoE deadline is 11:59 UTC the next day. Abstract, paper, rebuttal and notification dates are kept, with the
  round name when the file gives one (e.g. "Paper deadline (ARR Submission)"). "TBD" stays empty.
- **Dates and place:** simple date ranges ("June 22-24, 2027") are read. Anything more complex (several cities
  with different dates) is kept as text in the description and the dates stay empty. A conference held in several
  cities gets no single city.
- Fees and prizes aren't in the data, so they show as not stated, and the prize line is hidden for conferences.

## How the Kaggle adapter behaves

- Reads the general competitions list (50 per page, at most 10 pages, 1.5 s apart). Your token goes only in the
  `Authorization` header to `api.kaggle.com`; it is never stored in the database or logged.
- A wrong or expired token makes the run fail with "Kaggle refused the request (HTTP 401). Check the API token in .env."
- **Kept:** title, link, host, one-line summary, reward text, evaluation metric, max team size, start date, entry,
  team-merger and final deadlines (all exact UTC times). Cash rewards like "$50,000" become a prize amount;
  "Knowledge", "Swag" or "Kudos" stay as text with no amount.
- Competitions past their deadline or with submissions closed are skipped. Entry is free.
- The test data for this adapter was **built from the field names in Kaggle's official SDK**, not recorded, because
  the API needs a signed-in token. It is labelled as such in `test/fixtures/kaggle/list-page.json`.

## How the Unstop adapter behaves

- **Identifies itself** with the User-Agent `AIOpportunityRadar/0.1 (student project; collects public event listings; respects robots.txt)`.
  Override it with `RADAR_USER_AGENT` in `.env`, for example to add a contact email.
- **Only one path.** Any URL except `/api/public/opportunity/search-result?…` on `unstop.com` is refused before a request is sent.
- **Polite pacing:** at least 2 seconds between requests, a 20-second timeout, up to 3 retries for errors 429 and 5xx with
  growing pauses, honouring `Retry-After`. At most 20 pages × 30 listings per type, per run.
- **Runs every 6 hours** when the worker is running. Two runs of the same source never overlap.
- **Unstop quirks handled:** Unstop ignores filter values it doesn't recognise, so every result is checked again
  (status must be `LIVE`, type must be one we asked for).
- **Never guesses:** no event start date is given by the listing, so it stays empty. A paid event without a fee
  amount shows "Paid". Prizes are totalled only when all cash prizes share one currency. A time of exactly 00:00
  is treated as "date only".
- **Out of scope:** listings that never mention AI or ML are stored as raw documents but not shown (counted as "skipped").

## Place and map data

| Data | Used for | Terms | Decision |
| --- | --- | --- | --- |
| **GeoNames** cities (population ≥ 1,000), via the `all-the-cities` npm package (MIT) | Placing events at their city; city search for saved places | Data under **CC BY 4.0**: free use with credit | Loaded into our own `place` table once. Credit shown under the city search and on the Map page. |
| **OpenStreetMap standard tiles** (`tile.openstreetmap.org`) | Map background on the Map page | Tile usage policy: fine for interactive maps viewed by people, with visible attribution; no bulk downloading, pre-seeding or offline use | Used for normal viewing only. Attribution always shown. Tile URL is configurable (`NEXT_PUBLIC_MAP_TILE_URL`) so the provider can be switched without a code change. |
| **Nominatim** (OpenStreetMap's geocoder) | Not used | Usage policy: max 1 request a second, and apps that geocode on a schedule count as bulk geocoding, which is "strongly discouraged"; autocomplete is forbidden | **Not used.** Our worker geocodes on a schedule and the city search is type-ahead, so both use the local city list instead. |

## Assessed and not used

Checked on 2026-12-17. Each was read in the built-in browser: robots.txt first, then the terms, then whether any
public API exists. A site is only used when **all three** allow it.

| Site | robots.txt | Terms | Why not |
| --- | --- | --- | --- |
| **HackerEarth** | Allows everything except login and AJAX paths | Terms **10.1(6)** bar reproducing content that isn't yours, except to view it on the service | No public API, and the listing pages are server-rendered HTML with no structured data, so scraping would be the only route. Not used. |
| **Major League Hacking (MLH)** | Allows crawling, and even sets `Content-Signal: search=yes, ai-input=yes` | Section **1** grants access "solely for your personal purposes and non-commercial use" and bars reproducing site materials without written consent; section **2** prohibits using the service commercially | The grant is personal-use only and there is no API. Not used. |
| **Luma** | Only a Googlebot group; nothing for other agents | Acceptable Use allows access only through their publicly supported interfaces; the copyright section bars reproducing site content without express written permission | Their API needs a paid **Luma Plus** subscription. Not used. |
| **Meetup** | — | — | The GraphQL API is an exclusive **Meetup Pro** feature (about $47/month), and only Pro members can create an OAuth client. Not pursued. |
| **Eventbrite** | Blocks a long list of scrapers | — | The **public event search API was shut down in December 2019**; the API now returns only your own organisation's events. No permitted way to search their listings. Not used. |
| **AIcrowd** | `Disallow: /` for ClaudeBot, GPTBot, CCBot and others | Terms **4.2** forbid "deep-link, reverse engineer, disassemble or monitor (e.g. spider, scrape) the Platform" | Both say no. Not used. |
| **DrivenData** | Allows `/competitions/` | Terms of Use, Prohibited Uses, forbid "Use any robot, spider or other automatic device, process or means to access the Website" without written consent | The terms override the open robots.txt. Not used. |
| **Topcoder** | Fully open (`Allow: /`) | No clause against automated access found | `api.topcoder.com/v5/challenges` returns 404 and `/challenges` now redirects to a marketing page. No working API found, so nothing to build against. Revisit if one appears. |
| **Dribbble** (design inspiration, not events) | — | Sections **7.1** and **11** prohibit scraping and copying content | Not used. |
| Paid scraping services (e.g. Apify actors) | — | — | They cost money and don't settle whether access is permitted. |

These rows are also stored in the `source` table with `access_status = 'blocked'` and the reason in `access_notes`,
and the app shows them on the **Sources** page, so a gap in coverage is visible rather than silent.

## How the Hack2Skill adapter behaves

- **Reads robots.txt first, every run** (`packages/adapters/src/robots.ts`), and skips any event whose `/event/<slug>`
  path it disallows, before fetching that event's details. The number skipped is logged.
- **Two endpoints only.** Anything else on `hack2skill.com` is refused before a request is sent.
- Reads both groups the listing returns (`flagshipEvents` and `communityEvents`), then fetches each event's
  details at the same polite pace as every other adapter (≥2 s apart). **Runs every 12 hours.**
- **Their template text is never stored.** Every event's short description is the same Lorem ipsum placeholder, and
  prizes are often "Coming Soon!", so the adapter drops placeholder text and takes the real write-up from the
  About section instead. An event with nothing real to say gets no description rather than a fake one.
- **Prizes** are read only when the text is an amount — "1 Lakh Rupees" and "₹1,50,000" become 100,000 and 150,000 INR;
  "Exciting prizes, certificates, recognition" yields nothing, and the prize shows as not stated.
- Honours each tag's and section's `isHidden` flag: anything the organiser hid is not shown here either.
- **Skipped:** events not yet approved, events whose registration and submission have both closed, and events that
  never mention AI or ML.

## Duplicates across sources

An opportunity listed on two sources is flagged, never merged automatically. A person reviews each
pair in **Admin → Duplicate review**, and the decision is recorded with who made it. Nothing is
deleted: a merged listing keeps every field and can be brought back. See `ARCHITECTURE.md`.

## Known limitations

- Unstop listings have no latitude/longitude, only city and state. Distance filtering arrives with geocoding (Milestone 5).
- Listings that disappear from Unstop (filled up, withdrawn) are not yet marked closed. They drop off Home once
  their registration deadline or end date passes.
- Kaggle's API isn't covered by a separate published API licence; if Kaggle asks, the adapter can be switched off
  with `enabled = false` on the `source` row.
- CCF Deadlines is volunteer-maintained and can lag behind official announcements. Always check the official site.
- Hack2Skill publishes no terms of use at all. The assessment rests on their robots.txt and on the fact that these
  endpoints serve their own public pages. If they publish terms that forbid this, the source row can be disabled.
- Hack2Skill lists many non-AI events (design challenges, quizzes); most of a run is filtered out, which is expected.
- Eight of the nine candidates assessed in Milestone 9 could not be used. Coverage grows by finding sources with
  open data or a real API, not by scraping around a prohibition.
