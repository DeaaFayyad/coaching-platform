/**
 * The wording and the fixed lists for quick logs and the journal. Pure and safe to import from the browser. The lists
 * match the CHECK constraints in 20261109000200_honest_checkins.sql; a test pins that they cannot drift apart.
 */
export const LOG_STATES = ["on_plan", "mostly", "off"] as const;
export type LogState = (typeof LOG_STATES)[number];

/** Neutral on purpose: an off day is information, not a mark. */
export const LOG_STATE_LABELS: Record<LogState, string> = { on_plan: "On plan", mostly: "Mostly on plan", off: "Off day" };

export const LOG_REASONS = ["stress", "social_event", "poor_sleep", "travel", "sick_injured", "busy", "cravings", "low_motivation", "other"] as const;
export type LogReason = (typeof LOG_REASONS)[number];
export const LOG_REASON_LABELS: Record<LogReason, string> = {
  stress: "Stress",
  social_event: "Social event",
  poor_sleep: "Poor sleep",
  travel: "Travel",
  sick_injured: "Sick or injured",
  busy: "Busy",
  cravings: "Cravings",
  low_motivation: "Low motivation",
  other: "Something else",
};

export const JOURNAL_THEMES = ["sleep", "stress", "injury", "motivation", "travel", "hunger", "social"] as const;
export type JournalTheme = (typeof JOURNAL_THEMES)[number];
export const JOURNAL_THEME_LABELS: Record<JournalTheme, string> = { sleep: "Sleep", stress: "Stress", injury: "Injury", motivation: "Motivation", travel: "Travel", hunger: "Hunger", social: "Social" };

export const VISIBILITIES = ["coach", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const MAX_QUICK_NOTE = 500;
export const MAX_JOURNAL = 4000;
export const MAX_HELP_NOTE = 500;

/** Where to turn, shown to the client the moment crisis language is detected. This app is not a crisis service and says so. */
export const SUPPORT = {
  lifeline: { name: "Lifeline", phone: "13 11 14", tel: "tel:131114", note: "24 hours, every day" },
  emergency: { name: "Emergency", phone: "000", tel: "tel:000", note: "If you or someone else is in danger" },
} as const;

/** The edit window after writing an entry that the coach could already read (the database enforces the same 15 minutes). */
export const TYPO_WINDOW_MINUTES = 15;

/** How the coach's release setting reads to a client, in words (used on the journal page and in settings). */
export function sealingExplanation(release: "at_check_in" | "immediately"): string {
  return release === "immediately"
    ? "Your coach can read notes you share with them as soon as you write them."
    : "Your coach can read notes you share with them once you send your check-in. Until then they stay sealed.";
}
