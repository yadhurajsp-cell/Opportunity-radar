import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { Button } from "@/components/ui/button";
import { Badge, Sticker } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, EmptyState, Panel } from "@/components/ui/card";
import { Alert, Field, Input } from "@/components/ui/form";
import { Marquee } from "@/components/ui/marquee";

export const metadata: Metadata = { title: "Design system" };

// A developer reference, not part of the product. Anyone may read it while developing;
// on a deployed site it is for admins only, so it does not become a public page by accident.
async function guard() {
  const { requireAdmin } = await import("@/lib/auth");
  const { env } = await import("@/lib/env");
  if (env.NODE_ENV === "production") await requireAdmin();
}

const COLORS = [
  ["primary", "#A12F00", "bg-primary"],
  ["primary-container", "#C8410C", "bg-primary-container"],
  ["secondary", "#006A61", "bg-secondary"],
  ["secondary-container", "#B3F5EB", "bg-secondary-container"],
  ["tertiary", "#864700", "bg-tertiary"],
  ["accent", "#D97707", "bg-accent"],
  ["surface", "#FFF8F6", "bg-surface"],
  ["surface-container-low", "#FFF1ED", "bg-surface-container-low"],
  ["on-surface", "#261814", "bg-on-surface"],
  ["outline-variant", "#E2BFB5", "bg-outline-variant"],
  ["success", "#146C2E", "bg-success"],
  ["error", "#BA1A1A", "bg-error"],
] as const;

// Live reference for Signal Grid (docs/design/stitch/DESIGN_SYSTEM.md), reachable at /design-system when signed in.
export default async function DesignSystemPage() {
  await guard();
  return (
    <>
      <PageHeader title="Design system · Signal Grid" />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-gutter-xl px-gutter-lg py-gutter-lg">
        <Card>
          <CardHeader title="Colour" description="Names match the Stitch screens in docs/design/stitch." />
          <CardBody className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {COLORS.map(([name, hex, cls]) => (
              <div key={name} className="flex items-center gap-3">
                <span className={`size-9 rounded-[8px] border-2 border-on-surface ${cls}`} />
                <span className="text-body-sm">
                  {name}
                  <span className="block font-mono text-mono-sm text-on-surface-variant">{hex}</span>
                </span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Type" description="Rubik for headlines, Plus Jakarta Sans for UI, Spline Sans Mono for dates and numbers." />
          <CardBody className="flex flex-col gap-2">
            <p className="font-headline text-display-lg font-bold">Display 48</p>
            <p className="font-headline text-headline-lg font-semibold">Headline 34</p>
            <p className="font-headline text-headline-md font-semibold">Headline 24</p>
            <p className="text-title-lg font-semibold">Title 18</p>
            <p className="text-body-lg">Body 16</p>
            <p className="text-body-md text-on-surface-variant">Body 14, secondary</p>
            <p className="font-mono text-mono-md">Reg closes: Dec 22, 2026 (4d left) · 250 km</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Buttons" />
          <CardBody className="flex flex-wrap gap-4">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="mint">Mint</Button>
            <Button variant="solid">Solid</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button disabled>Disabled</Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Badges and stickers" description="Match score and verification always look different." />
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Badge tone="category">Hackathon</Badge>
              <Badge tone="match">94% match</Badge>
              <Badge tone="verified">Verified · Source</Badge>
              <Badge tone="pending">Source pending</Badge>
              <Badge tone="closing">Closes in 2 days</Badge>
              <Badge tone="closed">Closed</Badge>
              <Badge tone="unknown">Undisclosed</Badge>
            </div>
            <div className="flex flex-wrap gap-3">
              <Sticker>Radar check-in</Sticker>
              <Sticker tone="amber" tilt="right">
                Built for students
              </Sticker>
              <Sticker tone="coral" tilt="none">
                Early access
              </Sticker>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Forms, panels and feedback" />
          <CardBody className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-4">
              <Field id="ds-email" label="Email" hint="Hint text sits under the control.">
                <Input id="ds-email" placeholder="you@university.edu" />
              </Field>
              <Field id="ds-bad" label="With an error" error="This field needs a value.">
                <Input id="ds-bad" aria-invalid="true" />
              </Field>
              <Alert>Something went wrong.</Alert>
              <Alert tone="success">Saved.</Alert>
            </div>
            <div className="flex flex-col gap-4">
              <Panel className="p-gutter-md text-body-md">A quiet panel with a thin warm outline.</Panel>
              <EmptyState title="Empty state" body="Explains why there's nothing here and what fills it." />
            </div>
          </CardBody>
        </Card>

        <Marquee items={["Ticker strip", "Pauses on hover", "Stops for reduced motion"]} className="rounded-[8px] border-2" />
      </div>
    </>
  );
}
