// Tracking statuses: shared by server and browser code.

/** The statuses a person can choose. ("discovered", also in the database enum, just means "not tracked".) */
export const TRACK_STATUSES = ["interested", "saved", "registered", "participating", "completed", "skipped", "withdrawn"] as const;
export type TrackStatus = (typeof TRACK_STATUSES)[number];

export const STATUS_LABELS: Record<TrackStatus, string> = {
  interested: "Interested",
  saved: "Saved",
  registered: "Registered",
  participating: "Participating",
  completed: "Completed",
  skipped: "Skipped",
  withdrawn: "Withdrawn",
};

/** Statuses that mean "not for me": such events leave the person's matches. */
export const DISMISSED: TrackStatus[] = ["skipped", "withdrawn"];
/** Statuses where upcoming deadlines still matter to the person. */
export const ACTIVE: TrackStatus[] = ["interested", "saved", "registered", "participating"];
