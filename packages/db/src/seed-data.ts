import { sql } from "drizzle-orm";
import type { Database } from "./client";
import { category, source, topic } from "./schema";

export const CATEGORIES = [
  ["hackathons", "Hackathons"],
  ["conferences", "Conferences"],
  ["workshops", "Workshops"],
  ["meetups", "Meetups"],
  ["bootcamps", "Bootcamps"],
  ["webinars", "Webinars"],
  ["competitions", "Competitions"],
  ["research-opportunities", "Research opportunities"],
  ["ai-ml-challenges", "AI/ML challenges"],
  ["developer-events", "Developer events"],
] as const;

export const TOPICS = [
  ["generative-ai", "Generative AI"],
  ["llms", "Large Language Models"],
  ["ai-agents", "AI Agents"],
  ["machine-learning", "Machine Learning"],
  ["deep-learning", "Deep Learning"],
  ["nlp", "Natural Language Processing"],
  ["rag", "Retrieval-Augmented Generation"],
  ["mlops", "MLOps"],
  ["computer-vision", "Computer Vision"],
  ["data-science", "Data Science"],
  ["robotics", "Robotics"],
  ["ai-research", "AI Research"],
] as const;

// Sources and the decision about each one (see SOURCE_STATUS.md for the evidence).
// A source is enabled only when its terms and robots.txt allow the access method
// and its adapter is implemented and tested.
export const SOURCES = [
  {
    slug: "unstop",
    name: "Unstop",
    baseUrl: "https://unstop.com",
    accessStatus: "active",
    enabled: true,
    accessNotes:
      "Public listing JSON under /api/public/, which robots.txt allows. Terms of use (checked 2026-12-16) have no clause against automated access.",
  },
  {
    slug: "ccf-deadlines",
    name: "CCF Deadlines",
    baseUrl: "https://github.com/ccfddl/ccf-deadlines",
    accessStatus: "active",
    enabled: true,
    accessNotes:
      "Open data under the MIT licence (conference/AI/*.yml), read through GitHub's API and raw file host. Community-maintained, so events are shown as listed, not verified.",
  },
  {
    slug: "kaggle",
    name: "Kaggle",
    baseUrl: "https://www.kaggle.com",
    accessStatus: "active",
    enabled: true,
    accessNotes:
      "Official Kaggle API with the user's own token (KAGGLE_API_TOKEN). Terms forbid crawling pages and copying a significant portion of content, so only listing facts are kept. Doesn't run until a token is set.",
  },
  {
    slug: "hack2skill",
    name: "Hack2Skill",
    baseUrl: "https://hack2skill.com",
    accessStatus: "active",
    enabled: true,
    accessNotes:
      "Public JSON endpoints their own pages call. robots.txt says Allow: / and Allow: /event/ and does not disallow /api/ (checked 2026-12-17); they publish no site-wide terms of use, only a privacy and a cookie policy. Their robots.txt also names ~480 individual events, which the adapter reads and skips on every run.",
  },
  {
    slug: "hackerearth",
    name: "HackerEarth",
    baseUrl: "https://www.hackerearth.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "robots.txt allows crawling, but there is no public API and the Terms of Service (section 10.1(6), checked 2026-12-17) bar reproducing content that isn't yours except to view it on the service. Scraping their pages would be the only route, so it isn't used.",
  },
  {
    slug: "mlh",
    name: "Major League Hacking",
    baseUrl: "https://www.mlh.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "robots.txt allows crawling, but the terms (sections 1 and 2, checked 2026-12-17) grant access \"solely for your personal purposes and non-commercial use\", bar reproducing site materials without written consent, and prohibit commercial use. There is no API.",
  },
  {
    slug: "luma",
    name: "Luma",
    baseUrl: "https://luma.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "Acceptable Use (checked 2026-12-17) allows access only through their publicly supported interfaces, and the copyright section bars reproducing site content without written permission. Their API needs a paid Luma Plus subscription.",
  },
  {
    slug: "meetup",
    name: "Meetup",
    baseUrl: "https://www.meetup.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "The GraphQL API is available only with an active Meetup Pro subscription (about $47/month), and only Pro members can create OAuth clients (checked 2026-12-17).",
  },
  {
    slug: "eventbrite",
    name: "Eventbrite",
    baseUrl: "https://www.eventbrite.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "Eventbrite shut down its public event search API in December 2019; the API now only returns your own organisation's events. Scraping their search pages would be the only route, and robots.txt blocks a long list of scrapers.",
  },
  {
    slug: "aicrowd",
    name: "AIcrowd",
    baseUrl: "https://www.aicrowd.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "Terms section 4.2 forbids monitoring the platform by spider or scrape, and copying any part of it (checked 2026-12-17). Their robots.txt also blocks AI crawlers outright.",
  },
  {
    slug: "drivendata",
    name: "DrivenData",
    baseUrl: "https://www.drivendata.org",
    accessStatus: "blocked",
    enabled: false,
    accessNotes:
      "Terms of Use, Prohibited Uses (checked 2026-12-17), forbid using \"any robot, spider or other automatic device, process or means to access the Website\" without written consent. No API.",
  },
  {
    slug: "devpost",
    name: "Devpost",
    baseUrl: "https://devpost.com",
    accessStatus: "blocked",
    enabled: false,
    accessNotes: "Terms of Service section 4 forbid automated access, scraping and crawling (checked 2026-12-16). Needs Devpost's written permission.",
  },
  {
    slug: "devfolio",
    name: "Devfolio",
    baseUrl: "https://devfolio.co",
    accessStatus: "blocked",
    enabled: false,
    accessNotes: "robots.txt says bulk data collectors are not allowed (checked 2026-12-16). Needs Devfolio's permission.",
  },
] as const;

/** Idempotent: safe to run any number of times. Updates names if they change. */
export async function seedDatabase(db: Database) {
  await db
    .insert(category)
    .values(CATEGORIES.map(([slug, name], i) => ({ slug, name, sortOrder: i })))
    .onConflictDoUpdate({
      target: category.slug,
      set: { name: sql`excluded.name`, sortOrder: sql`excluded.sort_order` },
    });

  await db
    .insert(topic)
    .values(TOPICS.map(([slug, name], i) => ({ slug, name, sortOrder: i })))
    .onConflictDoUpdate({
      target: topic.slug,
      set: { name: sql`excluded.name`, sortOrder: sql`excluded.sort_order` },
    });

  // The access decision is policy, so re-running the seed applies the current decision.
  await db
    .insert(source)
    .values(SOURCES.map((x) => ({ ...x })))
    .onConflictDoUpdate({
      target: source.slug,
      set: {
        name: sql`excluded.name`,
        baseUrl: sql`excluded.base_url`,
        accessStatus: sql`excluded.access_status`,
        accessNotes: sql`excluded.access_notes`,
        enabled: sql`excluded.enabled`,
      },
    });
}
