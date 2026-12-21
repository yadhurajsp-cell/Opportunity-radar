import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences, getTaxonomy } from "@/lib/preferences/data";
import { listTimezones } from "@/lib/preferences/timezones";
import {
  finishOnboardingAction,
  saveEventTypesAction,
  saveNotificationsAction,
  saveProfileAction,
  saveTopicsAction,
} from "@/app/actions/preferences";
import { EventTypesForm, NotificationsForm, ProfileForm, TopicsForm } from "@/components/preferences/forms";
import { LocationsManager } from "@/components/preferences/locations-manager";
import { Button } from "@/components/ui/button";
import { Sticker } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Set up your radar" };

const STEPS = [
  { title: "About you", body: "Your education helps us check eligibility. Everything except your name is optional." },
  { title: "Your topics", body: "What do you want to learn, build or compete in?" },
  { title: "Kinds of events", body: "Which opportunities and formats should we look for?" },
  { title: "Where you are", body: "Add one or more places. In-person events are matched within each radius." },
  { title: "Notifications", body: "How should we tell you about new matches and deadlines?" },
] as const;

function SkipLink({ to }: { to: string }) {
  return (
    <Button asChild variant="ghost">
      <Link href={to}>Skip for now</Link>
    </Button>
  );
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser();
  const raw = Number((await searchParams).step ?? "1");
  const step = Number.isInteger(raw) && raw >= 1 && raw <= STEPS.length ? raw : 1;
  const next = `/onboarding?step=${step + 1}`;
  const [prefs, taxonomy] = await Promise.all([getPreferences(db, user.id), getTaxonomy(db)]);
  const meta = STEPS[step - 1]!;

  return (
    <div className="flex flex-col gap-8 pt-10">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Sticker tone="amber">
            Step {step} of {STEPS.length}
          </Sticker>
          {step > 1 ? (
            <Link href={`/onboarding?step=${step - 1}`} className="text-label-md text-on-surface-variant hover:text-primary">
              ← Back
            </Link>
          ) : null}
        </div>
        <div
          className="h-3 overflow-hidden rounded-full border-2 border-on-surface bg-surface-container-lowest"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={STEPS.length}
          aria-valuenow={step}
          aria-label="Setup progress"
        >
          <div className="h-full bg-primary" style={{ width: `${(step / STEPS.length) * 100}%` }} />
        </div>
        <h1 className="mt-2 text-headline-lg-mobile font-semibold sm:text-headline-lg">{meta.title}</h1>
        <p className="text-body-lg text-on-surface-variant">{meta.body}</p>
      </div>

      <div className="funky-card rounded-md bg-surface-container-lowest p-6 sm:p-8">
        {step === 1 ? (
          <ProfileForm
            action={saveProfileAction.bind(null, next)}
            initial={{
              name: prefs.name,
              timezone: prefs.profile?.timezone ?? "Asia/Kolkata",
              educationLevel: prefs.profile?.educationLevel ?? null,
              institution: prefs.profile?.institution ?? null,
              fieldOfStudy: prefs.profile?.fieldOfStudy ?? null,
              graduationYear: prefs.profile?.graduationYear ?? null,
            }}
            timezones={listTimezones()}
            submitLabel="Continue"
            footer={<SkipLink to={next} />}
          />
        ) : step === 2 ? (
          <TopicsForm
            action={saveTopicsAction.bind(null, next)}
            topics={taxonomy.topics}
            selected={prefs.topicIds}
            submitLabel="Continue"
            footer={<SkipLink to={next} />}
          />
        ) : step === 3 ? (
          <EventTypesForm
            action={saveEventTypesAction.bind(null, next)}
            categories={taxonomy.categories}
            selectedCategories={prefs.categoryIds}
            selectedFormats={prefs.formats}
            submitLabel="Continue"
            footer={<SkipLink to={next} />}
          />
        ) : step === 4 ? (
          <div className="flex flex-col gap-6">
            <LocationsManager locations={prefs.locations} />
            <div className="flex items-center gap-3 border-t border-outline-variant pt-5">
              <Button asChild>
                <Link href={next}>Continue</Link>
              </Button>
              {prefs.locations.length === 0 ? <span className="text-body-sm text-on-surface-variant">You can add locations later in Settings.</span> : null}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <NotificationsForm
              action={saveNotificationsAction.bind(null, "/home")}
              initial={prefs.notifications}
              submitLabel="Finish setup"
              finishOnboarding
            />
            {/* A separate form: forms can't be nested inside each other. */}
            <form action={finishOnboardingAction} className="border-t border-outline-variant pt-4">
              <Button type="submit" variant="ghost">
                Skip and finish with default settings
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
