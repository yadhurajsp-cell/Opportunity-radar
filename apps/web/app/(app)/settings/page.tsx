import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPreferences, getTaxonomy } from "@/lib/preferences/data";
import { listTimezones } from "@/lib/preferences/timezones";
import {
  saveEventTypesAction,
  saveNotificationsAction,
  saveProfileAction,
  saveTopicsAction,
} from "@/app/actions/preferences";
import { EventTypesForm, NotificationsForm, ProfileForm, TopicsForm } from "@/components/preferences/forms";
import { LocationsManager } from "@/components/preferences/locations-manager";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

const SECTIONS = [
  ["profile", "Profile"],
  ["locations", "Locations"],
  ["interests", "Interests"],
  ["notifications", "Notifications"],
] as const;

// One page of stacked sections. Each section saves on its own.
export default async function SettingsPage() {
  const user = await requireUser();
  const [prefs, taxonomy] = await Promise.all([getPreferences(db, user.id), getTaxonomy(db)]);

  return (
    <>
      <PageHeader title="Profile & settings" locations={prefs.locations} />
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-gutter-xl px-gutter-lg py-gutter-lg">
        <nav aria-label="Settings sections" className="flex flex-wrap gap-2">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-[8px] border-2 border-on-surface bg-surface-container-lowest px-3 py-1 text-label-lg font-medium hover:bg-secondary-container"
            >
              {label}
            </a>
          ))}
        </nav>

        <Card id="profile" className="scroll-mt-24">
          <CardHeader title="Profile & education" description="Used to check eligibility and to show times in your zone." />
          <CardBody>
            <ProfileForm
              action={saveProfileAction.bind(null, null)}
              initial={{
                name: prefs.name,
                timezone: prefs.profile?.timezone ?? "Asia/Kolkata",
                educationLevel: prefs.profile?.educationLevel ?? null,
                institution: prefs.profile?.institution ?? null,
                fieldOfStudy: prefs.profile?.fieldOfStudy ?? null,
                graduationYear: prefs.profile?.graduationYear ?? null,
              }}
              timezones={listTimezones()}
              submitLabel="Save profile"
            />
          </CardBody>
        </Card>

        <Card id="locations" className="scroll-mt-24">
          <CardHeader
            title="Locations & radius"
            description="In-person and hybrid events match your saved places. Online events are always included."
          />
          <CardBody>
            <LocationsManager locations={prefs.locations} />
          </CardBody>
        </Card>

        <Card id="interests" className="scroll-mt-24">
          <CardHeader title="Technical interests & categories" description="Tunes your recommendations." />
          <CardBody className="flex flex-col gap-8">
            <TopicsForm action={saveTopicsAction.bind(null, null)} topics={taxonomy.topics} selected={prefs.topicIds} submitLabel="Save topics" />
            <div className="border-t border-outline-variant pt-6">
              <EventTypesForm
                action={saveEventTypesAction.bind(null, null)}
                categories={taxonomy.categories}
                selectedCategories={prefs.categoryIds}
                selectedFormats={prefs.formats}
                submitLabel="Save event types"
              />
            </div>
          </CardBody>
        </Card>

        <Card id="notifications" className="scroll-mt-24">
          <CardHeader title="Notifications" description="Reminders are only sent for opportunities you save or register for." />
          <CardBody>
            <NotificationsForm action={saveNotificationsAction.bind(null, null)} initial={prefs.notifications} submitLabel="Save notifications" />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
