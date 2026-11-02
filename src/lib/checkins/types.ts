export const QUESTION_TYPES = ["scale", "number", "text", "yes_no", "photo"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Body measurements a number question can feed into the client's progress (body_metrics columns). */
export const LINKED_METRICS = ["weight_kg", "body_fat_pct", "waist_cm", "hips_cm", "chest_cm", "arm_cm", "thigh_cm"] as const;
export type LinkedMetric = (typeof LINKED_METRICS)[number];

/** Same bounds as the CHECK constraints on body_metrics, so a bad value is caught before the database says no. */
export const METRIC_RANGES: Record<LinkedMetric, { min: number; max: number; label: string; unit: string }> = {
  weight_kg: { min: 20, max: 400, label: "Weight", unit: "kg" },
  body_fat_pct: { min: 2, max: 70, label: "Body fat", unit: "%" },
  waist_cm: { min: 30, max: 300, label: "Waist", unit: "cm" },
  hips_cm: { min: 30, max: 300, label: "Hips", unit: "cm" },
  chest_cm: { min: 30, max: 300, label: "Chest", unit: "cm" },
  arm_cm: { min: 10, max: 100, label: "Arm", unit: "cm" },
  thigh_cm: { min: 20, max: 150, label: "Thigh", unit: "cm" },
};

export interface QuestionConfig {
  /** scale: inclusive bounds (whole numbers). */
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  /** number: display unit. */
  unit?: string;
  /** number: also record the answer in the client's progress. */
  linked_metric?: LinkedMetric;
}

export interface Question {
  id: string;
  type: QuestionType;
  label: string;
  required: boolean;
  help: string;
  config: QuestionConfig;
}

/** What a check-in stores: the form as it was when the check-in was created (D-023). */
export interface FormSnapshot {
  name: string;
  questions: Question[];
}

/** One answer as the client sends it. Exactly one value field is set. */
export interface AnswerInput {
  question_id: string;
  value_number?: number | null;
  value_text?: string | null;
  value_bool?: boolean | null;
  photo_id?: string | null;
}

export const SCALE_DEFAULTS = { min: 1, max: 10 } as const;
export const MAX_QUESTIONS = 30;
export const MAX_TEXT_ANSWER = 2000;
