import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BellRing, Compass, Gauge, MapPinned } from "lucide-react";
import { CATEGORIES, SOURCES, TOPICS } from "@radar/db";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Badge, Sticker } from "@/components/ui/badge";
import { Marquee } from "@/components/ui/marquee";
import { getSession } from "@/lib/auth";

const TICKER = [
  "Hackathons · Conferences · Workshops · AI/ML challenges",
  "Online events everywhere + in-person within your radius",
  "Match score and source verification, never mixed up",
  "Undisclosed means undisclosed: no invented prizes",
  "Every deadline in one place",
];

const FEATURES = [
  {
    icon: MapPinned,
    title: "Several cities, one radius each",
    body: "Online events show up wherever you are. In-person and hybrid ones match each place you save, within the distance you choose.",
  },
  {
    icon: Gauge,
    title: "Match score vs. verification",
    body: "How well an event fits you is kept separate from whether its listing was checked against the source. Missing details are marked Undisclosed.",
  },
  {
    icon: BellRing,
    title: "Milestones and deadlines",
    body: "Registration, abstract, prototype and final submission dates in one timeline, with reminders for what you track.",
  },
];

const STEPS = [
  ["Gather and de-duplicate", "Public listings from hackathon platforms and communities are collected once and merged, keeping a link to each original source."],
  ["Filter and rank", "Your education, topics and locations decide what you see, and each card says why it matched."],
  ["Track and get reminded", "Save what interests you, mark it registered, and get reminders before each deadline."],
] as const;

export default async function LandingPage() {
  if (await getSession()) redirect("/home");

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-30 border-b-2 border-on-surface bg-surface-container-lowest">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center justify-between gap-4 px-page-margin">
          <Logo compact />
          <nav className="hidden items-center gap-6 text-body-md text-on-surface-variant md:flex" aria-label="Page sections">
            <a href="#features" className="hover:text-primary">
              Features
            </a>
            <a href="#categories" className="hover:text-primary">
              Categories
            </a>
            <a href="#how" className="hover:text-primary">
              How it works
            </a>
          </nav>
          <div className="flex items-center gap-3">
            <Button asChild variant="secondary" size="sm" className="h-9">
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm" className="h-9">
              <Link href="/sign-up">Get started</Link>
            </Button>
          </div>
        </div>
      </header>
      <Marquee items={TICKER} className="border-t-0" />

      <section className="bg-radar-dots">
        <div className="mx-auto grid max-w-[1360px] items-center gap-12 px-page-margin py-16 lg:grid-cols-[1.15fr_1fr] lg:py-20">
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap gap-3">
              <Sticker tone="mint">
                <span className="size-2 rounded-full bg-secondary animate-radar-ping" aria-hidden="true" />
                AI &amp; ML radar
              </Sticker>
              <Sticker tone="amber" tilt="right">
                Built for students
              </Sticker>
              <Sticker tone="coral" tilt="none" className="-rotate-1">
                Early access
              </Sticker>
            </div>
            <h1 className="text-display-lg-mobile font-bold sm:text-display-lg">
              Every AI &amp; ML opportunity, filtered for your eligibility and location.
            </h1>
            <p className="max-w-xl text-body-lg text-on-surface-variant">
              Stop checking dozens of college boards, posts and event portals. AI Opportunity Radar brings hackathons,
              competitions, conferences and research openings together, and shows what fits your degree, interests and
              travel radius before you click register.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <Button asChild size="lg">
                <Link href="/sign-up">
                  <Compass aria-hidden="true" />
                  Create your free account
                </Link>
              </Button>
              <Button asChild variant="secondary" size="lg">
                <Link href="/sign-in">Sign in</Link>
              </Button>
            </div>
            <dl className="mt-2 grid gap-4 border-t-2 border-on-surface/80 pt-5 sm:grid-cols-3">
              {[
                ["01 · Availability", "Online everywhere + in-person within your radius"],
                ["02 · Eligibility", "Student, year and team rules up front"],
                ["03 · Deadlines", "Milestones and closing-soon alerts"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-mono text-mono-sm uppercase text-primary">{k}</dt>
                  <dd className="mt-1 text-body-sm text-on-surface-variant">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ExamplePanel />
        </div>
      </section>

      <section id="features" className="border-t-2 border-on-surface bg-surface-container-low">
        <div className="mx-auto max-w-[1360px] px-page-margin py-section lg:py-20">
          <h2 className="max-w-2xl text-headline-lg-mobile font-semibold sm:text-headline-lg">Built to take you from discovery to submission</h2>
          <p className="mt-2 text-body-md text-on-surface-variant">Each card answers what matters before you spend hours on an application.</p>
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <div key={title} className="funky-card funky-card-hover rounded-md bg-surface-container-lowest p-gutter-lg">
                <Icon className="size-6 text-primary" aria-hidden="true" />
                <h3 className="mt-3 text-title-md font-semibold">{title}</h3>
                <p className="mt-2 text-body-md text-on-surface-variant">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="categories" className="border-t-2 border-on-surface bg-surface">
        <div className="mx-auto grid max-w-[1360px] gap-8 px-page-margin py-section lg:grid-cols-[1fr_1.4fr] lg:py-20">
          <div>
            <h2 className="text-headline-lg-mobile font-semibold sm:text-headline-lg">
              {CATEGORIES.length} kinds of opportunity, {TOPICS.length} AI/ML topics
            </h2>
            <p className="mt-3 text-body-md text-on-surface-variant">
              A weekend LLM hackathon, a summer research fellowship or a local MLOps workshop: every listing is sorted
              into one searchable set.
            </p>
          </div>
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="rounded-md border-2 border-on-surface bg-surface-container-lowest p-gutter-lg">
              <h3 className="text-title-sm font-semibold">Opportunity categories</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {CATEGORIES.map(([slug, name]) => (
                  <li key={slug}>
                    <Badge tone="neutral">{name}</Badge>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-md border-2 border-on-surface bg-surface-container-lowest p-gutter-lg">
              <h3 className="text-title-sm font-semibold">Tracked AI/ML topics</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {TOPICS.map(([slug, name]) => (
                  <li key={slug}>
                    <Badge tone="category">{name}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="border-t-2 border-on-surface bg-surface-container-low">
        <div className="mx-auto max-w-[1360px] px-page-margin py-section lg:py-20">
          <h2 className="text-headline-lg-mobile font-semibold sm:text-headline-lg">How AI Opportunity Radar works</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="rounded-md border border-outline-variant bg-surface-container-lowest p-gutter-lg">
                <span className="font-mono text-mono-sm uppercase text-primary">Step {i + 1}</span>
                <h3 className="mt-2 text-title-md font-semibold">{title}</h3>
                <p className="mt-2 text-body-md text-on-surface-variant">{body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 flex flex-col items-start gap-4 rounded-md border-2 border-on-surface bg-inverse-surface p-gutter-xl text-inverse-on-surface sm:flex-row sm:items-center sm:justify-between">
            <p className="font-headline text-headline-md font-semibold">Start building your AI opportunity radar.</p>
            <Button asChild size="lg">
              <Link href="/sign-up">
                Create your free account
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t-2 border-on-surface bg-surface-container-lowest">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-2 px-page-margin py-6 text-body-sm text-on-surface-variant sm:flex-row sm:justify-between">
          <p>
            AI Opportunity Radar · Early access. Live sources: {SOURCES.filter((x) => x.enabled).map((x) => x.name).join(", ")}.
          </p>
          <p>The cards above are layout examples, not real listings.</p>
        </div>
      </footer>
    </div>
  );
}

/** Shows how an opportunity card is laid out. Clearly labelled as an example: no real events are claimed. */
function ExamplePanel() {
  const cards = [
    { cat: "Hackathon", title: "Example: AI agents hackathon", meta: "Organiser · In person · distance from your city", left: "Reg closes: date (days left)", right: "Prize: Undisclosed" },
    { cat: "Competition", title: "Example: RAG benchmark challenge", meta: "Organiser · Online · open worldwide", left: "Reg closes: date", right: "Fee: Free" },
  ];
  return (
    <div className="funky-card overflow-hidden rounded-md bg-surface-container-lowest" aria-label="Example of an opportunity card layout">
      <div className="flex items-center justify-between border-b-2 border-on-surface bg-secondary-container px-4 py-2.5">
        <span className="text-label-md font-semibold text-on-secondary-container">What each opportunity shows</span>
        <span className="font-mono text-mono-sm text-on-secondary-container">Layout example</span>
      </div>
      <div className="flex flex-col gap-3 p-4">
        {cards.map((c) => (
          <div key={c.title} className="rounded-md border border-outline-variant p-4">
            <div className="flex items-center justify-between gap-2">
              <Badge tone="category">{c.cat}</Badge>
              <div className="flex gap-1.5">
                <Badge tone="match">Match %</Badge>
                <Badge tone="verified">Verified · Source</Badge>
              </div>
            </div>
            <p className="mt-2 text-title-md font-semibold">{c.title}</p>
            <p className="mt-0.5 text-body-sm text-on-surface-variant">{c.meta}</p>
            <div className="mt-3 flex items-center justify-between border-t border-outline-variant pt-2.5">
              <span className="font-mono text-mono-sm text-tertiary">{c.left}</span>
              <span className="text-body-sm text-on-surface-variant">{c.right}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
