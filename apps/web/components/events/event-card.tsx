import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { EventCard as EventCardData } from "@/lib/events/queries";
import { countdown, formatDeadline, formatLabel, formatMoney } from "@/lib/events/format";
import { Badge, Sticker } from "@/components/ui/badge";
import { TrackControl } from "@/components/tracking/track-control";
import { cn } from "@/lib/utils";

/** Source data decides these links, so only plain web links are allowed (no javascript: and the like). */
export function safeHref(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "#";
  } catch {
    return "#";
  }
}

function prizeText(e: EventCardData) {
  if (e.categorySlug === "conferences") return null; // conferences don't have prizes
  const money = formatMoney(e.prizePoolAmount, e.prizePoolCurrency);
  if (money) return `Prizes ${money}${e.aiFilled.includes("prize") ? "*" : ""}`;
  return e.prizeStatus === "undisclosed" ? "Prize: Undisclosed" : "Prize: not stated";
}

function feeText(e: EventCardData) {
  const t = e.isFree === true ? "Free" : e.isFree === false ? "Paid" : "Fee not stated";
  return e.aiFilled.includes("fee") ? `${t}*` : t;
}

/** Footnote for facts that came from the AI reading (each checked against a quote from the listing). */
function AiNote({ e }: { e: EventCardData }) {
  if (!e.aiFilled.length) return null;
  return (
    <p className="text-label-sm text-on-surface-variant">
      * {e.aiFilled.join(", ")} read from the description by AI, backed by a quote from the listing.
    </p>
  );
}

/** Match score with its best reason, and any caution. */
function MatchLine({ e }: { e: EventCardData }) {
  const { score, reasons, cautions } = e.match;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-body-sm">
        <span className="font-semibold">Why: </span>
        {reasons.length ? reasons.slice(0, 2).join(" · ") : "Open AI/ML opportunity"}
      </p>
      {cautions.length ? <p className="text-body-sm text-warning">Check: {cautions[0]}</p> : null}
      <span className="sr-only">Match score {score} out of 100. Listing quality {e.quality.score} out of 100.</span>
    </div>
  );
}

function Deadline({ e, timeZone, now }: { e: EventCardData; timeZone: string; now: Date }) {
  const d = e.nextDeadline;
  if (!d) return <p className="font-mono text-mono-sm text-on-surface-variant">Deadline: not stated</p>;
  const c = countdown(d.dueAt, now, timeZone);
  return (
    <p className={cn("font-mono text-mono-sm", c.urgent ? "text-warning" : "text-on-surface-variant")}>
      {d.label}: {formatDeadline(d.dueAt, d.timeKnown, timeZone)} ({c.text})
    </p>
  );
}

/** "Verified" only when read from the organiser's own platform; community lists are shown as "Listed on". */
function SourceBadge({ e }: { e: EventCardData }) {
  return e.verified ? (
    <Badge tone="verified" className="whitespace-nowrap">
      Verified · {e.sourceName}
    </Badge>
  ) : (
    <Badge tone="category" className="whitespace-nowrap" title="From a community-maintained list. Check the official site.">
      Listed on {e.sourceName}
    </Badge>
  );
}

/** Where the main button goes: the organiser's site for community-listed events, else the listing. */
export function primaryLink(e: EventCardData) {
  if (!e.verified && e.officialUrl && safeHref(e.officialUrl) !== "#") return { href: safeHref(e.officialUrl), text: "Official site" };
  return { href: safeHref(e.sourceUrl), text: `Open on ${e.sourceName}` };
}

/** Opportunity card in the Signal Grid style. Links to the original listing until event pages exist (Milestone 6). */
export function EventCard({ e, timeZone, now }: { e: EventCardData; timeZone: string; now: Date }) {
  return (
    <article className="funky-card funky-card-hover flex flex-col justify-between gap-gutter-md rounded-md bg-surface-container-lowest p-gutter-lg">
      <header className="flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between gap-gutter-sm">
          <Badge tone="category">{e.categoryName ?? "Opportunity"}</Badge>
          <span className="font-mono text-mono-sm text-on-surface-variant">{feeText(e)}</span>
        </div>
        <div className="flex items-start justify-between gap-gutter-sm">
          <h3 className="text-title-md font-semibold">
            <Link href={`/events/${e.id}`} className="hover:text-primary hover:underline">
              {e.title}
            </Link>
          </h3>
          <Sticker tone={e.match.score >= 75 ? "mint" : "amber"} tilt="right" className="shrink-0" aria-hidden="true" title={`Match ${e.match.score}/100 · listing quality ${e.quality.score}/100 (${e.quality.label})`}>
            {e.match.score}% match
          </Sticker>
        </div>
        <p className="text-body-sm text-on-surface-variant">
          {[e.organizer, formatLabel(e.format), e.format !== "online" ? e.city : null].filter(Boolean).join(" · ")}
        </p>
        {e.summary ? (
          <p className="text-body-sm">
            <span className="font-mono text-mono-sm uppercase text-on-surface-variant">AI summary · </span>
            {e.summary}
          </p>
        ) : null}
      </header>
      <MatchLine e={e} />
      <div className="flex flex-col gap-gutter-xs border-t border-outline-variant/60 pt-gutter-sm">
        <p className="text-body-sm text-on-surface-variant">
          {[e.topics.length ? `Topics: ${e.topics.slice(0, 3).join(", ")}` : null, prizeText(e)].filter(Boolean).join(" · ")}
        </p>
        <Deadline e={e} timeZone={timeZone} now={now} />
        <AiNote e={e} />
      </div>
      <div>
        <SourceBadge e={e} />
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <TrackControl eventId={e.id} status={e.tracking?.status ?? null} title={e.title} size="sm" />
        <a
          href={primaryLink(e).href}
          target="_blank"
          rel="noopener noreferrer"
          className="funky-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[8px] bg-primary px-3 py-1 text-label-md font-semibold text-on-primary hover:bg-primary-container"
        >
          {primaryLink(e).text}
          <ExternalLink className="size-3.5" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </footer>
    </article>
  );
}

/** Compact row for the "recently discovered" list. */
export function EventRow({ e, timeZone, now }: { e: EventCardData; timeZone: string; now: Date }) {
  const d = e.nextDeadline;
  const c = d ? countdown(d.dueAt, now, timeZone) : null;
  const link = primaryLink(e);
  return (
    <div className="flex flex-col gap-gutter-sm px-gutter-lg py-gutter-md hover:bg-surface-container-low/50">
      <div className="flex min-w-0 flex-col gap-gutter-xs">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <Link href={`/events/${e.id}`} className="text-title-sm font-semibold hover:text-primary hover:underline">
            {e.title}
          </Link>
          <span className="rounded-[6px] bg-surface-container px-1.5 py-0.5 text-label-sm text-on-surface-variant">
            {formatLabel(e.format)}
            {e.format !== "online" && e.city ? ` · ${e.city}` : ""}
          </span>
        </div>
        <span className="text-body-sm text-on-surface-variant">
          {[e.organizer, e.verified ? `Source: ${e.sourceName}` : `Listed on ${e.sourceName}`, e.categorySlug === "conferences" ? null : formatMoney(e.prizePoolAmount, e.prizePoolCurrency)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      {/* Deadline on its own line (labels can be long), then the actions. */}
      <span className={cn("font-mono text-mono-sm", c?.urgent ? "text-warning" : "text-on-surface-variant")}>
        {d ? `${d.label}: ${formatDeadline(d.dueAt, false, timeZone)} · ${c!.text}` : "Deadline not stated"}
      </span>
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <TrackControl eventId={e.id} status={e.tracking?.status ?? null} title={e.title} size="sm" />
        <a
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-[8px] border border-outline-variant px-2.5 py-1 text-label-md hover:border-primary hover:text-primary"
          aria-label={`View ${e.title} ${link.text === "Official site" ? "on its official site" : `on ${e.sourceName}`} (opens in a new tab)`}
        >
          View
        </a>
      </div>
    </div>
  );
}
