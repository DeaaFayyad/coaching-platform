/**
 * What a coach can ask for, and the words for it. Pure: shared by the coach's form, the client's screens, the server actions and
 * the tests. Words the client reads are kind and specific: a request is something their coach would love, never something owed.
 */
export const REQUEST_TYPES = ["form_check_video", "photo", "warmup_breakdown", "posing_video", "weigh_in", "reflection", "meal_photo", "custom"] as const;
export type RequestType = (typeof REQUEST_TYPES)[number];

export const REMINDER_MODES = ["at_exercise", "any_workout", "end_of_workout", "today_screen", "next_check_in"] as const;
export type ReminderMode = (typeof REMINDER_MODES)[number];

export const DUE_KINDS = ["this_session", "by_date", "no_rush"] as const;
export type DueKind = (typeof DUE_KINDS)[number];

export const REQUEST_STATUSES = ["open", "submitted", "reviewed", "needs_redo", "closed"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** How a client can answer. */
export type AnswerKind = "video" | "photo" | "text" | "number";

export interface RequestTypeSpec {
  label: string;
  /** One line for the coach's type picker. */
  blurb: string;
  answers: AnswerKind[];
  /** Whether the coach picks an exercise (or types one) for it. */
  exercise: boolean;
  defaultReminder: ReminderMode;
  /** What the client's main button says for each way of answering. */
  titleHint: string;
}

export const TYPE_SPECS: Record<RequestType, RequestTypeSpec> = {
  form_check_video: { label: "Form-check video", blurb: "A short clip of one lift, so you can check technique.", answers: ["video"], exercise: true, defaultReminder: "at_exercise", titleHint: "Bench press form check" },
  photo: { label: "Photo", blurb: "For example a post-workout pump photo.", answers: ["photo"], exercise: false, defaultReminder: "end_of_workout", titleHint: "Post-workout pump photo" },
  warmup_breakdown: { label: "Warm-up routine breakdown", blurb: "Walk you through their warm-up, on video or in writing.", answers: ["video", "text"], exercise: false, defaultReminder: "any_workout", titleHint: "Walk me through your warm-up" },
  posing_video: { label: "Posing video", blurb: "A clip of their poses, from a list you give.", answers: ["video"], exercise: false, defaultReminder: "end_of_workout", titleHint: "Posing video" },
  weigh_in: { label: "Weigh-in or measurement", blurb: "A number: weight in kg, or a measurement in cm.", answers: ["number"], exercise: false, defaultReminder: "today_screen", titleHint: "Weekly weigh-in" },
  reflection: { label: "Written reflection or question", blurb: "A few words in their own time.", answers: ["text"], exercise: false, defaultReminder: "next_check_in", titleHint: "How did the block feel?" },
  meal_photo: { label: "Meal photo", blurb: "A photo of what they are eating.", answers: ["photo"], exercise: false, defaultReminder: "today_screen", titleHint: "Photo of your usual breakfast" },
  custom: { label: "Custom", blurb: "Anything else: you say what you would like.", answers: ["video", "photo", "text"], exercise: true, defaultReminder: "today_screen", titleHint: "What would you like to ask?" },
};

export const isRequestType = (v: unknown): v is RequestType => typeof v === "string" && (REQUEST_TYPES as readonly string[]).includes(v);

export const REMINDER_LABELS: Record<ReminderMode, { label: string; hint: string }> = {
  at_exercise: { label: "When they reach this exercise", hint: "A card on that exercise in their workout." },
  any_workout: { label: "During any workout", hint: "A card at the start of their next workout." },
  end_of_workout: { label: "At the end of a workout", hint: "A tick-off item at the bottom of the workout and on the finish screen." },
  today_screen: { label: "On their Today screen", hint: "A card on Today until it's done." },
  next_check_in: { label: "In their next check-in", hint: "Shown with the check-in, nothing during workouts." },
};

export const DUE_LABELS: Record<DueKind, string> = { this_session: "This session", by_date: "By a date", no_rush: "No rush" };

/** What the coach sees for a status. */
export const COACH_STATUS: Record<RequestStatus, { label: string; hint: string }> = {
  open: { label: "Open", hint: "Waiting for the client." },
  submitted: { label: "Submitted", hint: "Ready for you to review." },
  reviewed: { label: "Reviewed", hint: "You've looked at it." },
  needs_redo: { label: "Needs redo", hint: "You asked for another go." },
  closed: { label: "Closed", hint: "Finished with." },
};

/** What the client sees. Gentle, and never a debt. */
export const CLIENT_STATUS: Record<RequestStatus, string> = {
  open: "Ready when you are",
  submitted: "Sent to your coach",
  reviewed: "Your coach has looked at it",
  needs_redo: "Your coach would like another go",
  closed: "All done",
};

/** "I can't" reasons a client can tap. A fixed list: nothing they say here is free text. */
export const CANT_REASONS = [
  { key: "no_space", label: "No space right now" },
  { key: "no_camera_setup", label: "Can't set up a camera" },
  { key: "injured", label: "I'm injured" },
  { key: "need_example", label: "I need an example" },
  { key: "other", label: "Something else" },
] as const;
export type CantReason = (typeof CANT_REASONS)[number]["key"];
export const REASON_LABEL: Record<CantReason, string> = Object.fromEntries(CANT_REASONS.map((r) => [r.key, r.label])) as Record<CantReason, string>;

export interface RequestDraft {
  type: RequestType;
  title: string;
  instructions: string;
  exerciseId: string | null;
  exerciseLabel: string;
  exampleUrl: string;
  dueKind: DueKind;
  dueOn: string | null;
  reminderMode: ReminderMode;
  repeatUntilDone: boolean;
  repeatCap: number;
}

export const DEFAULT_REPEAT_CAP = 3;

export const blankDraft = (type: RequestType = "form_check_video"): RequestDraft => ({
  type,
  title: "",
  instructions: "",
  exerciseId: null,
  exerciseLabel: "",
  exampleUrl: "",
  dueKind: "no_rush",
  dueOn: null,
  reminderMode: TYPE_SPECS[type].defaultReminder,
  repeatUntilDone: false,
  repeatCap: DEFAULT_REPEAT_CAP,
});

/** The ready-made starting points every coach has. They can save their own beside these. */
export const BUILTIN_TEMPLATES: { id: string; name: string; /** The library exercise this one is about, by name, looked up when the template is used. */ libraryName?: string; draft: RequestDraft }[] = [
  {
    id: "builtin-bench",
    name: "Bench press form video",
    libraryName: "Barbell Bench Press",
    draft: { ...blankDraft("form_check_video"), title: "Bench press form video", instructions: "Film one working set from the side, with your whole body and the bar in frame. 20 to 30 seconds is plenty.", exerciseLabel: "Bench press", reminderMode: "at_exercise", repeatUntilDone: true },
  },
  {
    id: "builtin-squat",
    name: "Squat form video",
    libraryName: "Barbell Back Squat",
    draft: { ...blankDraft("form_check_video"), title: "Squat form video", instructions: "Film one working set from the side, whole body in frame. 20 to 30 seconds is plenty.", exerciseLabel: "Squat", reminderMode: "at_exercise", repeatUntilDone: true },
  },
  {
    id: "builtin-deadlift",
    name: "Deadlift form video",
    libraryName: "Conventional Deadlift",
    draft: { ...blankDraft("form_check_video"), title: "Deadlift form video", instructions: "Film one working set from the side, so I can see your back and the bar path.", exerciseLabel: "Deadlift", reminderMode: "at_exercise", repeatUntilDone: true },
  },
  {
    id: "builtin-pump",
    name: "Post-workout pump photo",
    draft: { ...blankDraft("photo"), title: "Post-workout pump photo", instructions: "A quick photo after your session. Whatever you're comfortable sharing.", reminderMode: "end_of_workout" },
  },
  {
    id: "builtin-warmup",
    name: "Warm-up routine breakdown",
    draft: { ...blankDraft("warmup_breakdown"), title: "Walk me through your warm-up", instructions: "Show me, or write it out, what you do before your first working set.", reminderMode: "any_workout" },
  },
  {
    id: "builtin-posing",
    name: "Posing video",
    draft: { ...blankDraft("posing_video"), title: "Posing video", instructions: "Front relaxed, front double biceps, side chest, back double biceps. A few seconds each.", reminderMode: "end_of_workout" },
  },
];

/** The first line of a request's instructions for lists, without cutting a word in half. */
export function oneLine(text: string, max = 90): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40))}…`;
}
