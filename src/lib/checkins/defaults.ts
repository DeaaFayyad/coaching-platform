import type { Question } from "./types";

const q = (id: string, partial: Omit<Question, "id" | "help" | "config" | "required"> & Partial<Pick<Question, "help" | "config" | "required">>): Question => ({
  id,
  required: false,
  help: "",
  config: {},
  ...partial,
});

/** The starter form every new coach gets. Short on purpose: a weekly check-in should take under 5 minutes. */
export const DEFAULT_FORM_NAME = "Weekly check-in";

/** The number of questions the builder suggests staying at or under. The starter form is within it. */
export const SUGGESTED_MAX_QUESTIONS = 8;

export const DEFAULT_QUESTIONS: Question[] = [
  q("weight", { type: "number", label: "Morning weight", help: "Same time and conditions each week if you can.", config: { unit: "kg", linked_metric: "weight_kg" } }),
  q("energy", { type: "scale", label: "Energy levels this week", required: true, config: { min: 1, max: 10, minLabel: "Drained", maxLabel: "Great" } }),
  q("sleep", { type: "scale", label: "Sleep quality", required: true, config: { min: 1, max: 10, minLabel: "Poor", maxLabel: "Great" } }),
  q("stress", { type: "scale", label: "Stress levels", required: true, config: { min: 1, max: 10, minLabel: "Calm", maxLabel: "Overwhelmed" } }),
  q("plan", { type: "scale", label: "How closely did you follow your nutrition plan?", required: true, config: { min: 1, max: 10, minLabel: "Barely", maxLabel: "Spot on" } }),
  // No "sessions completed" and no photo question: the app already knows the first from logged workouts, and photos live in Progress.
  q("pain", { type: "text", label: "Any pain, niggles or injuries?", help: "Tell us even if it seems small." }),
  q("wins", { type: "text", label: "What went well this week?" }),
  // The specific one: a general "how was your week" gets a general answer. Naming meals, days and sessions, and saying
  // plainly that a slip is useful information, is what gets the real answer.
  q("struggles", {
    type: "text",
    label: "Was there a meal, day or session that didn't go to plan? What happened?",
    help: "Anything that didn't go to plan is useful to your coach, not a mark against you. Say where you'd like help too.",
  }),
];
