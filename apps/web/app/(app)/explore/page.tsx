import type { Metadata } from "next";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  List,
  Map as MapIcon,
  Search,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { schema as s } from "@radar/db";
import { getPreferences } from "@/lib/preferences/data";
import { loadEventCards } from "@/lib/events/queries";
import {
  activeFilterChips,
  explore,
  exploreHref,
  parseExploreParams,
  type ExploreFilters,
} from "@/lib/events/explore";
import { toMapEvents } from "@/lib/map/events";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, EmptyState } from "@/components/ui/card";
import { EventCard } from "@/components/events/event-card";
import { OpportunityMap } from "@/components/map/opportunity-map";
import {
  ExploreForm,
  FilterRail,
  FORM_ID,
} from "@/components/explore/explore-form";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Explore" };

const SORT_LABELS = {
  match: "Best match",
  deadline: "Nearest deadline",
  distance: "Closest",
  new: "Recently discovered",
} as const;

function Check({
  name,
  value,
  checked,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 py-1 text-body-md hover:bg-surface-container-low">
      <input
        type="checkbox"
        form={FORM_ID}
        name={name}
        value={value}
        defaultChecked={checked}
        className="size-4 accent-[var(--color-primary)]"
      />
      {children}
    </label>
  );
}

function Pill({
  name,
  value,
  checked,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="cursor-pointer">
      <input
        type="checkbox"
        form={FORM_ID}
        name={name}
        value={value}
        defaultChecked={checked}
        className="peer sr-only"
      />
      <span className="inline-block rounded-full border-2 border-outline-variant px-2.5 py-1 text-label-md transition-colors peer-checked:border-on-surface peer-checked:bg-secondary-container peer-checked:text-on-secondary-container peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary hover:border-outline">
        {children}
      </span>
    </label>
  );
}

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="border-b border-outline-variant py-4 first:pt-0 last:border-0">
      {/* Floated so the legend sits inside the group's padding like a normal heading. */}
      <legend className="float-left mb-2 w-full font-mono text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
        {title}
      </legend>
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

function activeCount(f: ExploreFilters) {
  return (
    f.categories.length +
    f.topics.length +
    f.formats.length +
    Number(f.where === "anywhere") +
    Number(f.closingSoon) +
    Number(f.freeOnly) +
    Number(f.prizeOnly) +
    Number(f.fitsMe) +
    Number(Boolean(f.from || f.to))
  );
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const [prefs, categories, topics, totalOpen] = await Promise.all([
    getPreferences(db, user.id),
    db.select().from(s.category).orderBy(s.category.sortOrder),
    db.select().from(s.topic).orderBy(s.topic.sortOrder),
    db.$count(s.event),
  ]);
  const f = parseExploreParams(await searchParams, {
    categories: categories.map((c) => c.slug),
    topics: topics.map((t) => t.slug),
  });
  const now = new Date();
  const tz = prefs.profile?.timezone ?? "Asia/Kolkata";
  const { cards } = await loadEventCards(
    db,
    now,
    {
      topicIds: prefs.topicIds,
      categoryIds: prefs.categoryIds,
      formats: prefs.formats,
      educationLevel: prefs.profile?.educationLevel ?? null,
      locations: prefs.locations,
      userId: user.id,
    },
    { search: f.q },
  );
  const r = explore(cards, f, now);
  const chips = activeFilterChips(f, {
    categories: Object.fromEntries(categories.map((c) => [c.slug, c.name])),
    topics: Object.fromEntries(topics.map((t) => [t.slug, t.name])),
  });
  const yourTopics = topics
    .filter((t) => prefs.topicIds.includes(t.id))
    .map((t) => t.slug);
  const yourCategories = categories
    .filter((c) => prefs.categoryIds.includes(c.id))
    .map((c) => c.slug);

  return (
    <>
      <PageHeader title="Explore" locations={prefs.locations} />
      <div className="mx-auto w-full max-w-[1360px] px-gutter-lg py-gutter-lg">
        <ExploreForm>
          {/* Search, sort and view */}
          <section className="funky-card mb-gutter-lg flex flex-col gap-3 rounded-md bg-surface-container-lowest p-gutter-md">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <label className="relative flex-1">
                <span className="sr-only">Search opportunities</span>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-on-surface-variant"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  name="q"
                  defaultValue={f.q}
                  placeholder="Search titles, organisers, descriptions… e.g. agents, RAG, IIT"
                  className="h-11 w-full rounded-md border-2 border-on-surface bg-surface pl-10 pr-3 text-body-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="funky-btn h-11 rounded-md bg-primary px-4 text-label-lg font-semibold text-on-primary"
                >
                  Search
                </button>
                <label className="flex items-center gap-2 text-label-lg">
                  <span className="text-on-surface-variant">Sort</span>
                  <select
                    name="sort"
                    defaultValue={f.sort}
                    className="h-11 rounded-md border-2 border-on-surface bg-surface px-2 text-body-md"
                  >
                    {Object.entries(SORT_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                <input type="hidden" name="view" value={f.view} />
                <div
                  className="flex overflow-hidden rounded-md border-2 border-on-surface"
                  role="group"
                  aria-label="View"
                >
                  {(["list", "map"] as const).map((v) => (
                    <Link
                      key={v}
                      href={exploreHref(f, { view: v, page: 1 })}
                      aria-current={f.view === v ? "true" : undefined}
                      className={cn(
                        "inline-flex h-10 items-center gap-1.5 px-3 text-label-lg font-semibold",
                        f.view === v
                          ? "bg-secondary-container text-on-secondary-container"
                          : "bg-surface hover:bg-surface-container-low",
                        v === "map" && "border-l-2 border-on-surface",
                      )}
                    >
                      {v === "list" ? (
                        <List className="size-4" aria-hidden="true" />
                      ) : (
                        <MapIcon className="size-4" aria-hidden="true" />
                      )}
                      {v === "list" ? "List" : "Map"}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-body-sm">
              {chips.length ? (
                <>
                  <span className="text-on-surface-variant">Active:</span>
                  {chips.map((c) => (
                    <Link
                      key={c.label}
                      href={c.href}
                      className="inline-flex items-center gap-1 rounded-full border-2 border-on-surface bg-secondary-container px-2.5 py-0.5 text-label-md font-semibold text-on-secondary-container hover:bg-surface"
                    >
                      {c.label}
                      <span aria-hidden="true">×</span>
                      <span className="sr-only">(remove filter)</span>
                    </Link>
                  ))}
                  <Link
                    href="/explore"
                    className="text-label-md font-semibold text-primary hover:underline"
                  >
                    Clear all
                  </Link>
                </>
              ) : (
                <span className="text-on-surface-variant">
                  {f.where === "reach"
                    ? prefs.locations.length
                      ? "Showing online events and in-person events within your places."
                      : "Showing online events. Save a place to include in-person events near you."
                    : "Showing everything."}
                </span>
              )}
              <span
                className="ml-auto font-mono text-mono-sm text-on-surface-variant"
                aria-live="polite"
              >
                {r.total} {r.total === 1 ? "result" : "results"}
              </span>
            </div>
          </section>
        </ExploreForm>

        <div className="grid gap-gutter-lg lg:grid-cols-[260px_1fr]">
          {/* Filter rail: a column from lg up, a sheet opened by the "Filters" button below that. */}
          <div>
            <FilterRail activeCount={activeCount(f)}>
              <FiltersBody
                f={f}
                categories={categories}
                topics={topics}
                yourTopics={yourTopics}
                yourCategories={yourCategories}
                hasPlaces={prefs.locations.length > 0}
              />
            </FilterRail>
          </div>
          <div className="min-w-0">
            {totalOpen === 0 ? (
              <Card>
                <CardBody>
                  <EmptyState
                    title="Nothing discovered yet"
                    body="Run `pnpm discover` to fetch opportunities, then come back."
                  />
                </CardBody>
              </Card>
            ) : r.total === 0 ? (
              <Card>
                <CardBody>
                  <EmptyState
                    title="No opportunities match these filters"
                    body={
                      f.where === "reach" && prefs.locations.length === 0
                        ? "Try “Anywhere”, or remove a filter."
                        : "Try removing a filter or a search word."
                    }
                  />
                  <div className="mt-3 text-center">
                    <Link
                      href="/explore"
                      className="text-label-lg font-semibold text-primary hover:underline"
                    >
                      Clear all filters
                    </Link>
                  </div>
                </CardBody>
              </Card>
            ) : f.view === "map" ? (
              <div className="flex flex-col gap-3">
                <OpportunityMap
                  places={prefs.locations.map((l) => ({
                    label: l.label,
                    lat: l.lat,
                    lon: l.lon,
                    radiusKm: l.radiusKm,
                  }))}
                  events={toMapEvents(r.mapItems, now, tz)}
                />
                <p className="text-body-sm text-on-surface-variant">
                  {r.mapItems.length} in-person or hybrid{" "}
                  {r.mapItems.length === 1 ? "result" : "results"} on the map.
                  {r.onlineCount
                    ? ` ${r.onlineCount} online ${r.onlineCount === 1 ? "result isn't" : "results aren't"} on the map.`
                    : ""}
                  {r.unplacedCount
                    ? ` ${r.unplacedCount} couldn't be placed.`
                    : ""}{" "}
                  <Link
                    href={exploreHref(f, { view: "list" })}
                    className="font-semibold text-primary hover:underline"
                  >
                    See them all as a list
                  </Link>
                </p>
              </div>
            ) : (
              <>
                <div className="grid gap-gutter-lg xl:grid-cols-2">
                  {r.items.map((e) => (
                    <EventCard key={e.id} e={e} timeZone={tz} now={now} />
                  ))}
                </div>
                {r.pages > 1 ? (
                  <nav
                    aria-label="Pages"
                    className="mt-gutter-lg flex flex-wrap items-center justify-between gap-3"
                  >
                    <span className="font-mono text-mono-sm text-on-surface-variant">
                      Page {r.page} of {r.pages}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <PageLink
                        f={f}
                        page={r.page - 1}
                        disabled={r.page === 1}
                        label="Previous"
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                        Previous
                      </PageLink>
                      {pageNumbers(r.page, r.pages).map((p, i) =>
                        p === null ? (
                          <span
                            key={`gap-${i}`}
                            className="px-1 text-on-surface-variant"
                          >
                            …
                          </span>
                        ) : (
                          <PageLink
                            key={p}
                            f={f}
                            page={p}
                            current={p === r.page}
                            label={`Page ${p}`}
                          >
                            {p}
                          </PageLink>
                        ),
                      )}
                      <PageLink
                        f={f}
                        page={r.page + 1}
                        disabled={r.page === r.pages}
                        label="Next"
                      >
                        Next
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </PageLink>
                    </div>
                  </nav>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function pageNumbers(page: number, pages: number): (number | null)[] {
  const want = new Set(
    [1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages),
  );
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1]! > 1) out.push(null);
    out.push(p);
  });
  return out;
}

function PageLink({
  f,
  page,
  disabled,
  current,
  label,
  children,
}: {
  f: ExploreFilters;
  page: number;
  disabled?: boolean;
  current?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  const cls =
    "inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-md border-2 px-2.5 text-label-lg font-semibold";
  if (disabled)
    return (
      <span
        className={cn(cls, "border-outline-variant text-on-surface-variant/50")}
        aria-disabled="true"
      >
        {children}
      </span>
    );
  return (
    <Link
      href={exploreHref(f, { page })}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      className={cn(
        cls,
        current
          ? "border-on-surface bg-primary text-on-primary"
          : "border-on-surface bg-surface-container-lowest hover:bg-secondary-container",
      )}
    >
      {children}
    </Link>
  );
}

function FiltersBody({
  f,
  categories,
  topics,
  yourTopics,
  yourCategories,
  hasPlaces,
}: {
  f: ExploreFilters;
  categories: { slug: string; name: string }[];
  topics: { slug: string; name: string }[];
  yourTopics: string[];
  yourCategories: string[];
  hasPlaces: boolean;
}) {
  const mine =
    yourTopics.length || yourCategories.length
      ? exploreHref({
          ...f,
          topics: yourTopics,
          categories: yourCategories,
          page: 1,
        })
      : null;
  return (
    <div className="funky-card rounded-md bg-surface-container-lowest p-gutter-md lg:w-[260px]">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-title-md font-semibold">Filters</h2>
        <Link
          href={exploreHref({
            ...f,
            categories: [],
            topics: [],
            formats: [],
            where: "reach",
            closingSoon: false,
            freeOnly: false,
            prizeOnly: false,
            fitsMe: false,
            from: null,
            to: null,
            page: 1,
          })}
          className="text-label-md font-semibold text-primary hover:underline"
        >
          Reset
        </Link>
      </div>
      {mine ? (
        <Link
          href={mine}
          className="mb-4 block rounded-md border-2 border-dashed border-outline px-3 py-2 text-label-md font-semibold hover:bg-secondary-container"
        >
          Use my interests
        </Link>
      ) : null}
      <Group title="Where">
        <div className="flex flex-col gap-1">
          <label className="flex cursor-pointer items-center gap-2.5 px-1 py-1 text-body-md">
            <input
              type="radio"
              form={FORM_ID}
              name="where"
              value="reach"
              defaultChecked={f.where === "reach"}
              className="size-4 accent-[var(--color-primary)]"
            />
            {hasPlaces
              ? "Within my places + online"
              : "Online (no place saved)"}
          </label>
          <label className="flex cursor-pointer items-center gap-2.5 px-1 py-1 text-body-md">
            <input
              type="radio"
              form={FORM_ID}
              name="where"
              value="anywhere"
              defaultChecked={f.where === "anywhere"}
              className="size-4 accent-[var(--color-primary)]"
            />
            Anywhere
          </label>
          <Link
            href="/settings#locations"
            className="px-1 text-label-md text-primary hover:underline"
          >
            {hasPlaces ? "Change places or radius" : "Add a place"}
          </Link>
        </div>
      </Group>
      <Group title="Format">
        <div className="flex flex-col">
          <Check
            name="format"
            value="online"
            checked={f.formats.includes("online")}
          >
            Online
          </Check>
          <Check
            name="format"
            value="offline"
            checked={f.formats.includes("offline")}
          >
            In person
          </Check>
          <Check
            name="format"
            value="hybrid"
            checked={f.formats.includes("hybrid")}
          >
            Hybrid
          </Check>
        </div>
      </Group>
      <Group title="Kind of event">
        <div className="flex flex-col">
          {categories.map((c) => (
            <Check
              key={c.slug}
              name="cat"
              value={c.slug}
              checked={f.categories.includes(c.slug)}
            >
              {c.name}
            </Check>
          ))}
        </div>
      </Group>
      <Group title="Topics">
        <div className="flex flex-wrap gap-1.5">
          {topics.map((t) => (
            <Pill
              key={t.slug}
              name="topic"
              value={t.slug}
              checked={f.topics.includes(t.slug)}
            >
              {t.name}
            </Pill>
          ))}
        </div>
      </Group>
      <Group title="Deadline, cost & eligibility">
        <div className="flex flex-col">
          <Check name="closing" value="1" checked={f.closingSoon}>
            Closing in 7 days
          </Check>
          <Check name="free" value="1" checked={f.freeOnly}>
            Free to enter
          </Check>
          <Check name="prize" value="1" checked={f.prizeOnly}>
            Prize amount stated
          </Check>
          <Check name="fits" value="1" checked={f.fitsMe}>
            Fits my education
          </Check>
        </div>
      </Group>
      <Group title="Event starts">
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-label-md">
            From
            <input
              type="date"
              form={FORM_ID}
              name="from"
              defaultValue={f.from ?? ""}
              className="h-9 rounded-md border-2 border-outline-variant bg-surface px-2 text-body-sm"
            />
          </label>
          <label className="flex flex-col gap-1 text-label-md">
            To
            <input
              type="date"
              form={FORM_ID}
              name="to"
              defaultValue={f.to ?? ""}
              className="h-9 rounded-md border-2 border-outline-variant bg-surface px-2 text-body-sm"
            />
          </label>
        </div>
        <p className="mt-2 text-body-sm text-on-surface-variant">
          Events without a stated start date are left out when you set dates.
        </p>
      </Group>
      <noscript>
        <button
          type="submit"
          form={FORM_ID}
          className="mt-3 w-full rounded-md bg-primary px-4 py-2 font-semibold text-on-primary"
        >
          Apply filters
        </button>
      </noscript>
    </div>
  );
}
