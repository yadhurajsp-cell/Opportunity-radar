"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/actions/preferences";
import { Field, Input } from "@/components/ui/form";
import { EDUCATION_LEVELS, FORMATS } from "@/lib/preferences/schema";
import { ChipGroup, FormResult, Select, SubmitButton, ToggleRow } from "./form-bits";

type Action = (prev: FormState, form: FormData) => Promise<FormState>;

export function ProfileForm({
  action,
  initial,
  timezones,
  submitLabel,
  footer,
}: {
  action: Action;
  initial: {
    name: string;
    timezone: string;
    educationLevel: string | null;
    institution: string | null;
    fieldOfStudy: string | null;
    graduationYear: number | null;
  };
  timezones: string[];
  submitLabel: string;
  footer?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormResult state={state} />
      <Field id="name" label="Name">
        <Input id="name" name="name" defaultValue={initial.name} required maxLength={100} autoComplete="name" />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="educationLevel" label="Education level">
          <Select id="educationLevel" name="educationLevel" defaultValue={initial.educationLevel ?? ""}>
            <option value="">Prefer not to say</option>
            {EDUCATION_LEVELS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="graduationYear" label="Graduation year" hint="Optional. Some events are only for certain years.">
          <Input id="graduationYear" name="graduationYear" type="number" min={1980} max={2045} defaultValue={initial.graduationYear ?? ""} />
        </Field>
      </div>
      <Field id="institution" label="College or organisation" hint="Optional">
        <Input id="institution" name="institution" defaultValue={initial.institution ?? ""} maxLength={150} />
      </Field>
      <Field id="fieldOfStudy" label="Field of study" hint="Optional, e.g. Computer Science">
        <Input id="fieldOfStudy" name="fieldOfStudy" defaultValue={initial.fieldOfStudy ?? ""} maxLength={100} />
      </Field>
      <Field id="timezone" label="Time zone" hint="Deadlines and reminders are shown in this time zone.">
        <Select id="timezone" name="timezone" defaultValue={initial.timezone}>
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        {footer}
      </div>
    </form>
  );
}

export function TopicsForm({
  action,
  topics,
  selected,
  submitLabel,
  footer,
}: {
  action: Action;
  topics: { id: number; name: string }[];
  selected: number[];
  submitLabel: string;
  footer?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormResult state={state} />
      <ChipGroup
        legend="Topics you care about"
        hint="Pick as many as you like. Matches on these rank higher."
        name="topic"
        options={topics.map((t) => ({ value: String(t.id), label: t.name }))}
        selected={selected.map(String)}
      />
      <div className="flex items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        {footer}
      </div>
    </form>
  );
}

export function EventTypesForm({
  action,
  categories,
  selectedCategories,
  selectedFormats,
  submitLabel,
  footer,
}: {
  action: Action;
  categories: { id: number; name: string }[];
  selectedCategories: number[];
  selectedFormats: string[];
  submitLabel: string;
  footer?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FormResult state={state} />
      <ChipGroup
        legend="Kinds of opportunity"
        hint="Leave empty to see every kind."
        name="category"
        options={categories.map((c) => ({ value: String(c.id), label: c.name }))}
        selected={selectedCategories.map(String)}
        look="checks"
      />
      <ChipGroup
        legend="Formats"
        hint="Online events are never filtered out by distance."
        name="format"
        options={FORMATS.map(([v, l]) => ({ value: v, label: l }))}
        selected={selectedFormats}
        look="checks"
      />
      <div className="flex items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        {footer}
      </div>
    </form>
  );
}

export function NotificationsForm({
  action,
  initial,
  submitLabel,
  finishOnboarding,
  footer,
}: {
  action: Action;
  initial: { emailDigest: boolean; inApp: boolean; digestHour: number; deadlineReminderDays: number };
  submitLabel: string;
  finishOnboarding?: boolean;
  footer?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormResult state={state} />
      {finishOnboarding ? <input type="hidden" name="finishOnboarding" value="1" /> : null}
      <ToggleRow
        name="emailDigest"
        label="Daily email digest"
        description="New matches, updates and this week's deadlines in one email, at the time below. Skipped on days with nothing new."
        defaultChecked={initial.emailDigest}
      />
      <ToggleRow
        name="inApp"
        label="In-app notifications"
        description="An unread count on Notifications in the sidebar. Notifications are always listed on that page."
        defaultChecked={initial.inApp}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="digestHour" label="Digest time" hint="In your time zone">
          <Select id="digestHour" name="digestHour" defaultValue={String(initial.digestHour)}>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {`${String(h).padStart(2, "0")}:00`}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="deadlineReminderDays" label="Deadline reminder" hint="For opportunities you track">
          <Select id="deadlineReminderDays" name="deadlineReminderDays" defaultValue={String(initial.deadlineReminderDays)}>
            {[1, 2, 3, 5, 7, 14].map((d) => (
              <option key={d} value={d}>
                {d} {d === 1 ? "day" : "days"} before
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        {footer}
      </div>
    </form>
  );
}
