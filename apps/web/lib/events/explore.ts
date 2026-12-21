// Explore: filters, sorting and pages over the scored event cards.
// Text search runs in SQL (see loadEventCards); every other filter runs here, on the same combined
// source + AI facts the cards show, so a filter never disagrees with what the card says.
import type { CardWithSlugs, EventCard } from "./queries";

export const SORTS = ["match", "deadline", "distance", "new"] as const;
export type Sort = (typeof SORTS)[number];
export const FORMATS = ["online", "offline", "hybrid"] as const;
export const PAGE_SIZE = 12;

export interface ExploreFilters {
  q: string;
  categories: string[];
  topics: string[];
  formats: (typeof FORMATS)[number][];
  /** "reach": online + in-person within your places (default). "anywhere": no place limit. */
  where: "reach" | "anywhere";
  /** Only entry deadlines within the next 7 days. */
  closingSoon: boolean;
  freeOnly: boolean;
  prizeOnly: boolean;
  /** Hide events whose eligibility seems to be for someone else. */
  fitsMe: boolean;
  /** Event start date range, YYYY-MM-DD (inclusive). */
  from: string | null;
  to: string | null;
  sort: Sort;
  view: "list" | "map";
  page: number;
}

type Params = Record<string, string | string[] | undefined>;
const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []).flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Reads filters from the page address. Unknown or malformed values are ignored, never trusted. */
export function parseExploreParams(p: Params, known: { categories: string[]; topics: string[] }): ExploreFilters {
  const sort = one(p.sort) as Sort;
  const from = one(p.from);
  const to = one(p.to);
  return {
    q: one(p.q).trim().slice(0, 100),
    categories: [...new Set(list(p.cat))].filter((c) => known.categories.includes(c)),
    topics: [...new Set(list(p.topic))].filter((t) => known.topics.includes(t)),
    formats: [...new Set(list(p.format))].filter((f): f is ExploreFilters["formats"][number] => (FORMATS as readonly string[]).includes(f)),
    where: one(p.where) === "anywhere" ? "anywhere" : "reach",
    closingSoon: one(p.closing) === "1",
    freeOnly: one(p.free) === "1",
    prizeOnly: one(p.prize) === "1",
    fitsMe: one(p.fits) === "1",
    from: isDate(from) ? from : null,
    to: isDate(to) ? to : null,
    sort: SORTS.includes(sort) ? sort : "match",
    view: one(p.view) === "map" ? "map" : "list",
    page: Math.max(1, Math.min(1000, Number.parseInt(one(p.page), 10) || 1)),
  };
}

/** The page address for a set of filters (defaults left out, so links stay short). */
export function exploreHref(f: ExploreFilters, change: Partial<ExploreFilters> = {}) {
  const n = { ...f, ...change };
  const q = new URLSearchParams();
  if (n.q) q.set("q", n.q);
  if (n.categories.length) q.set("cat", n.categories.join(","));
  if (n.topics.length) q.set("topic", n.topics.join(","));
  if (n.formats.length) q.set("format", n.formats.join(","));
  if (n.where === "anywhere") q.set("where", "anywhere");
  if (n.closingSoon) q.set("closing", "1");
  if (n.freeOnly) q.set("free", "1");
  if (n.prizeOnly) q.set("prize", "1");
  if (n.fitsMe) q.set("fits", "1");
  if (n.from) q.set("from", n.from);
  if (n.to) q.set("to", n.to);
  if (n.sort !== "match") q.set("sort", n.sort);
  if (n.view === "map") q.set("view", "map");
  if (n.page > 1) q.set("page", String(n.page));
  const s = q.toString();
  return s ? `/explore?${s}` : "/explore";
}

const DAY = 86_400_000;
const eligibilityCaution = (c: EventCard) => c.match.cautions.some((x) => x.startsWith("Eligibility says"));

export function filterCards(cards: CardWithSlugs[], f: ExploreFilters, now: Date) {
  const fromT = f.from ? Date.parse(`${f.from}T00:00:00Z`) : null;
  const toT = f.to ? Date.parse(`${f.to}T23:59:59Z`) : null;
  return cards.filter((c) => {
    if (f.categories.length && !(c.categorySlug && f.categories.includes(c.categorySlug))) return false;
    if (f.topics.length && !c.topicSlugs.some((t) => f.topics.includes(t))) return false;
    if (f.formats.length && !(c.format && (f.formats as string[]).includes(c.format))) return false;
    if (f.where === "reach" && c.reach === "no") return false;
    if (f.closingSoon && !(c.nextDeadline && c.nextDeadline.dueAt.getTime() - now.getTime() <= 7 * DAY)) return false;
    if (f.freeOnly && c.isFree !== true) return false;
    if (f.prizeOnly && !c.prizePoolAmount) return false;
    if (f.fitsMe && eligibilityCaution(c)) return false;
    if (fromT !== null || toT !== null) {
      // A date filter needs a known start date; events without one are left out rather than guessed.
      if (!c.startsAt) return false;
      const t = c.startsAt.getTime();
      if (fromT !== null && t < fromT) return false;
      if (toT !== null && t > toT) return false;
    }
    return true;
  });
}

const deadlineT = (c: EventCard) => c.nextDeadline?.dueAt.getTime() ?? Infinity;
const newest = (a: EventCard, b: EventCard) => b.discoveredAt.getTime() - a.discoveredAt.getTime() || b.id - a.id;

export function sortCards<T extends EventCard>(cards: T[], sort: Sort): T[] {
  const out = [...cards];
  switch (sort) {
    case "match":
      return out.sort((a, b) => b.match.score - a.match.score || deadlineT(a) - deadlineT(b) || newest(a, b));
    case "deadline":
      return out.sort((a, b) => deadlineT(a) - deadlineT(b) || b.match.score - a.match.score);
    case "distance": {
      // Nearest in-person first, then online/hybrid (no travel needed), then in-person events with no known place.
      const rank = (c: EventCard) => (c.distance && c.format !== "online" ? c.distance.km : c.format === "offline" ? 1e9 : 1e8);
      return out.sort((a, b) => rank(a) - rank(b) || b.match.score - a.match.score);
    }
    case "new":
      return out.sort(newest);
  }
}

export function explore(cards: CardWithSlugs[], f: ExploreFilters, now: Date) {
  const matching = sortCards(filterCards(cards, f, now), f.sort);
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const strip = ({ topicSlugs: _t, ...c }: CardWithSlugs): EventCard => c;
  return {
    total: matching.length,
    page,
    pages,
    items: matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(strip),
    /** In-person/hybrid results that can go on the map (all pages). */
    mapItems: matching.filter((c) => c.point && c.format !== "online").map(strip),
    onlineCount: matching.filter((c) => c.format === "online").length,
    unplacedCount: matching.filter((c) => c.format !== "online" && !c.point && c.format !== null).length,
  };
}

/** Human-readable chips for the active filters, each with a link that removes it. */
export function activeFilterChips(f: ExploreFilters, names: { categories: Record<string, string>; topics: Record<string, string> }) {
  const chips: { label: string; href: string }[] = [];
  if (f.q) chips.push({ label: `"${f.q}"`, href: exploreHref(f, { q: "", page: 1 }) });
  for (const c of f.categories) chips.push({ label: names.categories[c] ?? c, href: exploreHref(f, { categories: f.categories.filter((x) => x !== c), page: 1 }) });
  for (const t of f.topics) chips.push({ label: names.topics[t] ?? t, href: exploreHref(f, { topics: f.topics.filter((x) => x !== t), page: 1 }) });
  for (const fm of f.formats)
    chips.push({ label: fm === "offline" ? "In person" : fm[0]!.toUpperCase() + fm.slice(1), href: exploreHref(f, { formats: f.formats.filter((x) => x !== fm), page: 1 }) });
  if (f.where === "anywhere") chips.push({ label: "Anywhere", href: exploreHref(f, { where: "reach", page: 1 }) });
  if (f.closingSoon) chips.push({ label: "Closing in 7 days", href: exploreHref(f, { closingSoon: false, page: 1 }) });
  if (f.freeOnly) chips.push({ label: "Free", href: exploreHref(f, { freeOnly: false, page: 1 }) });
  if (f.prizeOnly) chips.push({ label: "Prize stated", href: exploreHref(f, { prizeOnly: false, page: 1 }) });
  if (f.fitsMe) chips.push({ label: "Fits my education", href: exploreHref(f, { fitsMe: false, page: 1 }) });
  if (f.from || f.to)
    chips.push({ label: `Starts ${f.from ?? "…"} to ${f.to ?? "…"}`, href: exploreHref(f, { from: null, to: null, page: 1 }) });
  return chips;
}
