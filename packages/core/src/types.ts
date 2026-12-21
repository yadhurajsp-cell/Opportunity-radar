/** What every source adapter turns a listing into. Unknown facts are null, never guessed. */
export type FactStatus = "known" | "undisclosed" | "unknown" | "conflicting";
export type EventFormat = "online" | "offline" | "hybrid";
export type DeadlineType =
  | "registration_open"
  | "registration"
  | "abstract"
  | "idea"
  | "prototype"
  | "final_submission"
  | "presentation"
  | "event_start"
  | "event_end"
  | "other";

export interface NormalizedDeadline {
  type: DeadlineType;
  label: string | null;
  dueAt: Date;
  /** false when the source gave only a date: the time of day is never assumed. */
  timeKnown: boolean;
}

export interface NormalizedEvent {
  /** The source's own id for the listing. */
  externalId: string;
  sourceUrl: string;
  title: string;
  description: string | null;
  categorySlug: string;
  organizer: string | null;
  organizerUrl: string | null;
  officialUrl: string | null;
  registrationUrl: string | null;
  format: EventFormat | null;
  venue: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  prizePoolAmount: number | null;
  prizePoolCurrency: string | null;
  prizeStatus: FactStatus;
  isFree: boolean | null;
  registrationFeeAmount: number | null;
  feeStatus: FactStatus;
  teamMin: number | null;
  teamMax: number | null;
  eligibility: string[];
  /** Topic slugs (see the taxonomy seed), from the listing's own words. */
  topicSlugs: string[];
  /** open = taking registrations, closed = registration over, unknown otherwise. */
  registrationOpen: boolean | null;
  deadlines: NormalizedDeadline[];
}
