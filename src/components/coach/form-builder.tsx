"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { callAction } from "@/components/shared/call-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveCheckInForm } from "@/lib/actions/checkins";
import { SUGGESTED_MAX_QUESTIONS } from "@/lib/checkins/defaults";
import { LINKED_METRICS, MAX_QUESTIONS, METRIC_RANGES, SCALE_DEFAULTS, type LinkedMetric, type Question, type QuestionType } from "@/lib/checkins/types";
import { saveFormSchema } from "@/lib/checkins/validate";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<QuestionType, string> = { scale: "Scale (1 to 10)", number: "Number", text: "Written answer", yes_no: "Yes / no", photo: "Photo" };
const select = "h-9 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const newId = () => `q_${crypto.randomUUID().slice(0, 8)}`;
const blank = (type: QuestionType): Question => ({
  id: newId(),
  type,
  label: "",
  required: false,
  help: "",
  config: type === "scale" ? { min: SCALE_DEFAULTS.min, max: SCALE_DEFAULTS.max } : {},
});

interface Props {
  id?: string;
  initialName: string;
  initialDescription: string;
  initialQuestions: Question[];
}

export function FormBuilder({ id, initialName, initialDescription, initialQuestions }: Props) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [questions, setQuestions] = useState<Question[]>(initialQuestions);
  const [adding, setAdding] = useState<QuestionType>("scale");
  const [saving, start] = useTransition();

  const patch = (i: number, change: Partial<Question>) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...change } : q)));
  const patchConfig = (i: number, change: Partial<Question["config"]>) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, config: { ...q.config, ...change } } : q)));
  const move = (i: number, by: -1 | 1) =>
    setQuestions((qs) => {
      const j = i + by;
      if (j < 0 || j >= qs.length) return qs;
      const copy = [...qs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });
  // Tidy empty strings out of the config before saving: the schema is strict about shape.
  const cleaned = (q: Question): Question => ({
    ...q,
    config: Object.fromEntries(Object.entries(q.config).filter(([, v]) => v !== "" && v !== undefined)),
  });

  function save() {
    const payload = { id, name, description, questions: questions.map(cleaned) };
    const parsed = saveFormSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = typeof issue.path[1] === "number" ? ` (question ${Number(issue.path[1]) + 1})` : "";
      toast.error(`${issue.message}${where}`);
      return;
    }
    start(async () => {
      const res = await callAction(saveCheckInForm(parsed.data), { success: "Form saved" });
      if (!res) return;
      if (!id) router.replace(`/coach/forms/${res.data.id}`);
      else router.refresh();
    });
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="form-name">Form name</Label>
          <Input id="form-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="form-desc">Description (only you see this)</Label>
          <Textarea id="form-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} />
        </div>
      </div>

      <ol className="grid gap-3" aria-label="Questions">
        {questions.map((q, i) => (
          <li key={q.id}>
            <Card>
              <CardContent className="grid gap-3 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-full bg-muted text-sm font-medium">{i + 1}</span>
                  <select aria-label={`Question ${i + 1} type`} value={q.type} onChange={(e) => patch(i, { type: e.target.value as QuestionType, config: e.target.value === "scale" ? { min: 1, max: 10 } : {} })} className={select}>
                    {Object.entries(TYPE_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 text-sm">
                    <input type="checkbox" checked={q.required} onChange={(e) => patch(i, { required: e.target.checked })} className="size-4" /> Required
                  </label>
                  <div className="ml-auto flex items-center">
                    <Button type="button" variant="ghost" size="icon" aria-label={`Move question ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUpIcon aria-hidden />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Move question ${i + 1} down`} disabled={i === questions.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDownIcon aria-hidden />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Delete question ${i + 1}`} onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}>
                      <Trash2Icon aria-hidden />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor={`q-label-${q.id}`}>Question</Label>
                  <Input id={`q-label-${q.id}`} value={q.label} onChange={(e) => patch(i, { label: e.target.value })} maxLength={200} placeholder="e.g. How did you sleep?" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor={`q-help-${q.id}`}>Hint (optional)</Label>
                  <Input id={`q-help-${q.id}`} value={q.help} onChange={(e) => patch(i, { help: e.target.value })} maxLength={300} />
                </div>

                {q.type === "scale" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor={`q-min-${q.id}`}>Low end label</Label>
                      <Input id={`q-min-${q.id}`} value={q.config.minLabel ?? ""} onChange={(e) => patchConfig(i, { minLabel: e.target.value })} maxLength={30} placeholder="e.g. Poor" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`q-max-${q.id}`}>High end label</Label>
                      <Input id={`q-max-${q.id}`} value={q.config.maxLabel ?? ""} onChange={(e) => patchConfig(i, { maxLabel: e.target.value })} maxLength={30} placeholder="e.g. Great" />
                    </div>
                  </div>
                ) : null}

                {q.type === "number" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor={`q-unit-${q.id}`}>Unit</Label>
                      <Input id={`q-unit-${q.id}`} value={q.config.unit ?? ""} onChange={(e) => patchConfig(i, { unit: e.target.value })} maxLength={10} placeholder="kg, cm, sessions…" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label htmlFor={`q-link-${q.id}`}>Also record in progress as</Label>
                      <select
                        id={`q-link-${q.id}`}
                        value={q.config.linked_metric ?? ""}
                        onChange={(e) => patchConfig(i, { linked_metric: (e.target.value || undefined) as LinkedMetric | undefined, unit: e.target.value ? METRIC_RANGES[e.target.value as LinkedMetric].unit : q.config.unit })}
                        className={cn(select, "w-full")}
                      >
                        <option value="">Nothing</option>
                        {LINKED_METRICS.map((m) => (
                          <option key={m} value={m}>
                            {METRIC_RANGES[m].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1.5">
          <Label htmlFor="add-type">Add a question</Label>
          <select id="add-type" value={adding} onChange={(e) => setAdding(e.target.value as QuestionType)} className={select}>
            {Object.entries(TYPE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <Button type="button" variant="outline" disabled={questions.length >= MAX_QUESTIONS} onClick={() => setQuestions((qs) => [...qs, blank(adding)])}>
          <PlusIcon aria-hidden /> Add
        </Button>
        <p className="text-sm text-muted-foreground">
          {questions.length} of {MAX_QUESTIONS} · about {SUGGESTED_MAX_QUESTIONS} is plenty, so clients finish in a few minutes.
          {questions.length > SUGGESTED_MAX_QUESTIONS + 2 ? " Long forms tend to get skipped or rushed." : ""}
        </p>
      </div>

      <div className="flex items-center gap-3 border-t pt-4">
        <Button type="button" onClick={save} disabled={saving} aria-busy={saving}>
          Save form
        </Button>
        <p className="text-sm text-muted-foreground">Changes apply to check-ins sent from now on. Past check-ins keep the questions they were sent with.</p>
      </div>
    </div>
  );
}
