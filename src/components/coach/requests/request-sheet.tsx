"use client";

import { plural } from "@/lib/format/plural";
import { Loader2Icon, SendIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { ExercisePicker, type PickerExercise } from "@/components/training/exercise-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { createRequests, loadRequestForm, saveRequestTemplate } from "@/lib/actions/requests";
import type { TemplateItem } from "@/lib/data/requests";
import { effectiveReminder, matchExercise, resolveDraft } from "@/lib/requests/resolve";
import { BUILTIN_TEMPLATES, DUE_KINDS, DUE_LABELS, REMINDER_LABELS, REMINDER_MODES, REQUEST_TYPES, TYPE_SPECS, blankDraft, isRequestType, type RequestDraft } from "@/lib/requests/spec";
import { cn } from "@/lib/utils";

export interface RequestFormData {
  exercises: PickerExercise[];
  recentIds: string[];
  favouriteIds: string[];
  templates: TemplateItem[];
  clients: { id: string; name: string }[];
}

const field = "flex h-11 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

const fromTemplate = (t: TemplateItem): RequestDraft => ({
  type: isRequestType(t.type) ? t.type : "custom",
  title: t.title,
  instructions: t.instructions,
  exerciseId: null,
  exerciseLabel: t.exerciseLabel,
  exampleUrl: t.exampleUrl ?? "",
  dueKind: (DUE_KINDS as readonly string[]).includes(t.dueKind) ? (t.dueKind as RequestDraft["dueKind"]) : "no_rush",
  dueOn: null,
  reminderMode: (REMINDER_MODES as readonly string[]).includes(t.reminderMode) ? (t.reminderMode as RequestDraft["reminderMode"]) : "today_screen",
  repeatUntilDone: t.repeatUntilDone,
  repeatCap: t.repeatCap,
});

/**
 * The "Request" button: opens the form for asking one client, or several at once, for something specific. The form's data (the
 * exercise library, templates, the client list) is fetched when it opens. Nothing is sent until the coach presses Send.
 */
export function RequestButton({
  clientId,
  sessionId = null,
  prefill,
  libraryName,
  templateId,
  suggestionKey,
  label = "Request",
  variant = "outline",
  size = "sm",
  className,
}: {
  clientId?: string;
  sessionId?: string | null;
  prefill?: Partial<RequestDraft>;
  /** The exact library exercise a built-in template means; the form links it on open. */
  libraryName?: string;
  /** The template `prefill` came from, so the form's "Start from a template" names it. */
  templateId?: string;
  suggestionKey?: string;
  label?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<RequestFormData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = async () => {
    setOpen(true);
    if (data) return;
    setError(null);
    const res = await loadRequestForm({});
    if (res.ok) setData(res.data as RequestFormData);
    else setError(res.message);
  };

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={() => void show()}>
        <SendIcon aria-hidden /> {label}
      </Button>
      <BottomSheet open={open} onOpenChange={setOpen} title="Ask for something" description="Pick what you'd like and how they'll be reminded. Nothing is sent until you press Send." className="md:max-w-2xl">
        {error ? (
          <p role="alert" className="py-4 text-body text-destructive">
            {error}
          </p>
        ) : !data ? (
          <div role="status" className="flex items-center gap-2 py-8 text-muted-foreground">
            <Loader2Icon className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Loading
          </div>
        ) : (
          <RequestForm data={data} clientId={clientId} sessionId={sessionId} prefill={prefill} libraryName={libraryName} templateId={templateId} suggestionKey={suggestionKey} onDone={() => setOpen(false)} />
        )}
      </BottomSheet>
    </>
  );
}

export function RequestForm({ data, clientId, sessionId, prefill, libraryName, templateId, suggestionKey, onDone }: { data: RequestFormData; clientId?: string; sessionId: string | null; prefill?: Partial<RequestDraft>; libraryName?: string; templateId?: string; suggestionKey?: string; onDone: () => void }) {
  const router = useRouter();
  const uid = useId();
  // A template or suggestion opens with its exercise already linked to the library, so it can be sent as it is.
  const start0 = useMemo(() => resolveDraft({ ...blankDraft(prefill?.type ?? "form_check_video"), ...prefill }, data.exercises, libraryName), [data.exercises, prefill, libraryName]);
  const [draft, setDraft] = useState<RequestDraft>(() => start0.draft);
  // Which template the form was started from: what the dropdown shows, however it was chosen.
  const [template, setTemplate] = useState(templateId ?? "");
  const [matchedFrom, setMatchedFrom] = useState<string | null>(() => (start0.matched && (prefill?.exerciseLabel || libraryName) ? (prefill?.exerciseLabel || libraryName || null) : null));
  const [clients, setClients] = useState<string[]>(clientId ? [clientId] : []);
  const [picker, setPicker] = useState(false);
  const [saveAs, setSaveAs] = useState("");
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState("");

  const spec = TYPE_SPECS[draft.type];
  const set = (patch: Partial<RequestDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const exerciseName = useMemo(() => data.exercises.find((e) => e.id === draft.exerciseId)?.name ?? null, [data.exercises, draft.exerciseId]);
  const shownClients = data.clients.filter((c) => c.name.toLowerCase().includes(filter.trim().toLowerCase()));

  const chooseType = (type: RequestDraft["type"]) => {
    const next = blankDraft(type);
    // Keep what they have already typed that still makes sense.
    setDraft((d) => ({ ...next, title: d.title, instructions: d.instructions, exampleUrl: d.exampleUrl, dueKind: d.dueKind, dueOn: d.dueOn, exerciseId: TYPE_SPECS[type].exercise ? d.exerciseId : null, exerciseLabel: TYPE_SPECS[type].exercise ? d.exerciseLabel : "", reminderMode: next.reminderMode === "at_exercise" && !d.exerciseId ? "any_workout" : next.reminderMode }));
  };

  const applyTemplate = (id: string) => {
    setTemplate(id);
    if (id === "") {
      setDraft(blankDraft("form_check_video"));
      setMatchedFrom(null);
      return;
    }
    const builtin = BUILTIN_TEMPLATES.find((t) => t.id === id);
    const own = data.templates.find((t) => t.id === id);
    const next = builtin ? builtin.draft : own ? fromTemplate(own) : null;
    if (!next) return;
    // Link its exercise to the library; with no confident match, "when they reach this exercise" becomes "during any workout".
    const r = resolveDraft(next, data.exercises, builtin?.libraryName);
    setDraft(r.draft);
    setMatchedFrom(r.matched ? (next.exerciseLabel || builtin?.libraryName || null) : null);
  };

  // What was typed for the exercise, matched to the library: offered as a one-tap confirm, and used on Send if they leave it.
  const typedMatch = useMemo(() => (!draft.exerciseId && spec.exercise ? matchExercise(draft.exerciseLabel, data.exercises) : null), [draft.exerciseId, draft.exerciseLabel, spec.exercise, data.exercises]);

  const submit = () => {
    setError(null);
    setFieldErrors({});
    if (clients.length === 0) return setError("Pick at least one client.");
    start(async () => {
      // Typed text is linked to the library where it clearly means one exercise; a reminder at an exercise needs one, so without a match it is "during any workout".
      const exerciseId = draft.exerciseId ?? typedMatch?.id ?? null;
      const mode = effectiveReminder(draft.reminderMode, exerciseId);
      const res = await createRequests({
        client_ids: clients,
        type: draft.type,
        title: draft.title,
        instructions: draft.instructions,
        exercise_id: exerciseId,
        exercise_label: exerciseId ? "" : draft.exerciseLabel,
        example_url: draft.exampleUrl,
        due_kind: draft.dueKind,
        due_on: draft.dueKind === "by_date" ? draft.dueOn : null,
        reminder_mode: mode,
        repeat_until_done: draft.repeatUntilDone,
        repeat_cap: draft.repeatCap,
        session_id: sessionId,
        suggestion_key: suggestionKey,
        origin: suggestionKey ? "suggestion" : "coach",
      });
      if (!res.ok) {
        setFieldErrors(res.fieldErrors ?? {});
        // Say it once: next to the field when there is one, otherwise here.
        return setError(Object.values(res.fieldErrors ?? {}).some((v) => v && v.length > 0) ? null : res.message);
      }
      if (mode !== draft.reminderMode) toast.info("No library exercise matched, so the reminder is set to “During any workout”.");
      if (saveTemplate && saveAs.trim()) {
        const saved = await saveRequestTemplate({ name: saveAs, type: draft.type, title: draft.title, instructions: draft.instructions, exercise_label: exerciseName ?? draft.exerciseLabel, example_url: draft.exampleUrl, due_kind: draft.dueKind, reminder_mode: draft.reminderMode, repeat_until_done: draft.repeatUntilDone, repeat_cap: draft.repeatCap });
        if (!saved.ok) toast.error(`The request was sent, but the template wasn't saved: ${saved.message}`);
      }
      toast.success(clients.length === 1 ? "Request sent" : `Request sent to ${plural(clients.length, "client")}`);
      onDone();
      router.refresh();
    });
  };

  const err = (k: string) => fieldErrors[k]?.[0];

  return (
    <form
      className="grid gap-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-tpl`} className="text-caption font-medium text-muted-foreground">
          Start from a template (optional)
        </label>
        <select id={`${uid}-tpl`} className={field} value={template} onChange={(e) => applyTemplate(e.target.value)}>
          <option value="">Blank request</option>
          <optgroup label="Ready-made">
            {BUILTIN_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </optgroup>
          {data.templates.length > 0 ? (
            <optgroup label="Your templates">
              {data.templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-body font-semibold">What are you asking for?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {REQUEST_TYPES.map((t) => (
            <label key={t} htmlFor={`${uid}-type-${t}`} className={cn("grid min-h-14 cursor-pointer grid-cols-[1rem_1fr] content-start items-start gap-x-3 gap-y-0.5 rounded-xl border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50", draft.type === t && "border-primary bg-brand-soft")}>
              <input id={`${uid}-type-${t}`} type="radio" name={`${uid}-type`} checked={draft.type === t} onChange={() => chooseType(t)} className="mt-1 size-4" />
              <span className="text-body font-medium">{TYPE_SPECS[t].label}</span>
              <span className="col-start-2 text-caption text-muted-foreground">{TYPE_SPECS[t].blurb}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-title`} className="text-body font-medium">
          Title
        </label>
        <Input id={`${uid}-title`} value={draft.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} placeholder={spec.titleHint} className="h-11 text-base" aria-invalid={!!err("title")} />
        {err("title") ? <p className="text-caption text-destructive">{err("title")}</p> : null}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-ins`} className="text-body font-medium">
          Instructions <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea id={`${uid}-ins`} value={draft.instructions} onChange={(e) => set({ instructions: e.target.value })} rows={3} maxLength={1500} className="text-base" placeholder={draft.type === "posing_video" ? "The poses you'd like, in order." : "What to film or write, and anything that helps."} />
      </div>

      {spec.exercise ? (
        <div className="grid gap-1.5">
          <span className="text-body font-medium">Exercise (optional)</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={() => setPicker(true)}>
              {exerciseName ?? "Choose from the library"}
            </Button>
            {draft.exerciseId ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => set({ exerciseId: null, reminderMode: draft.reminderMode === "at_exercise" ? "any_workout" : draft.reminderMode })}>
                <XIcon aria-hidden /> Clear
              </Button>
            ) : (
              <>
                <label htmlFor={`${uid}-exl`} className="sr-only">
                  Or describe the exercise
                </label>
                <Input id={`${uid}-exl`} value={draft.exerciseLabel} onChange={(e) => set({ exerciseLabel: e.target.value })} maxLength={120} placeholder="or type it, e.g. Deadlift" className="h-11 min-w-48 flex-1 text-base" />
              </>
            )}
          </div>
          {draft.exerciseId && matchedFrom ? (
            <p className="text-caption text-muted-foreground">
              Matched “{matchedFrom}” to <span className="font-medium text-foreground">{exerciseName}</span> in the library. Not right? Choose another above.
            </p>
          ) : null}
          {!draft.exerciseId && typedMatch ? (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => { set({ exerciseId: typedMatch.id, exerciseLabel: "" }); setMatchedFrom(draft.exerciseLabel); }}>
              Use {typedMatch.name} from the library
            </Button>
          ) : null}
          {!draft.exerciseId && !typedMatch && draft.exerciseLabel.trim().length >= 3 ? <p className="text-caption text-muted-foreground">Not found in the library, so it stays as your words and the reminder will be &ldquo;During any workout&rdquo;.</p> : null}
          {err("exercise_id") ? <p className="text-caption text-destructive">{err("exercise_id")}</p> : null}
          <ExercisePicker open={picker} onOpenChange={setPicker} exercises={data.exercises} recentIds={data.recentIds} favouriteIds={data.favouriteIds} role="coach" title="Which exercise?" onPick={(e) => set({ exerciseId: e.id, exerciseLabel: "", ...(draft.reminderMode === "any_workout" && spec.defaultReminder === "at_exercise" ? { reminderMode: "at_exercise" as const } : {}) })} />
        </div>
      ) : null}

      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-ex`} className="text-body font-medium">
          Example video link <span className="font-normal text-muted-foreground">(optional, https)</span>
        </label>
        <Input id={`${uid}-ex`} value={draft.exampleUrl} onChange={(e) => set({ exampleUrl: e.target.value })} type="url" inputMode="url" placeholder="https://" className="h-11 text-base" aria-invalid={!!err("example_url")} />
        {err("example_url") ? <p className="text-caption text-destructive">{err("example_url")}</p> : null}
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-body font-semibold">When would you like it?</legend>
        <div className="flex flex-wrap gap-2">
          {DUE_KINDS.map((k) => (
            <label key={k} htmlFor={`${uid}-due-${k}`} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50", draft.dueKind === k && "border-primary bg-brand-soft")}>
              <input id={`${uid}-due-${k}`} type="radio" name={`${uid}-due`} checked={draft.dueKind === k} onChange={() => set({ dueKind: k })} className="size-4" />
              <span className="text-body">{DUE_LABELS[k]}</span>
            </label>
          ))}
        </div>
        {draft.dueKind === "by_date" ? (
          <div className="grid max-w-56 gap-1">
            <label htmlFor={`${uid}-date`} className="text-caption text-muted-foreground">
              Date
            </label>
            <Input id={`${uid}-date`} type="date" value={draft.dueOn ?? ""} onChange={(e) => set({ dueOn: e.target.value || null })} className="h-11 text-base" aria-invalid={!!err("due_on")} />
            {err("due_on") ? <p className="text-caption text-destructive">{err("due_on")}</p> : null}
          </div>
        ) : null}
        <p className="text-caption text-muted-foreground">Clients never see this as a deadline. It reads as &ldquo;your coach would love this by…&rdquo;.</p>
      </fieldset>

      <div className="grid gap-1.5">
        <label htmlFor={`${uid}-rem`} className="text-body font-semibold">
          Remind them
        </label>
        <select id={`${uid}-rem`} className={field} value={draft.reminderMode} onChange={(e) => set({ reminderMode: e.target.value as RequestDraft["reminderMode"] })}>
          {REMINDER_MODES.map((m) => (
            <option key={m} value={m} disabled={m === "at_exercise" && !draft.exerciseId && !typedMatch}>
              {REMINDER_LABELS[m].label}
              {m === "at_exercise" && !draft.exerciseId && !typedMatch ? " (pick an exercise first)" : ""}
            </option>
          ))}
        </select>
        <p className="text-caption text-muted-foreground">{REMINDER_LABELS[draft.reminderMode].hint}</p>
        <label htmlFor={`${uid}-rep`} className="mt-1 flex min-h-11 items-center gap-3 text-body">
          <input id={`${uid}-rep`} type="checkbox" checked={draft.repeatUntilDone} onChange={(e) => set({ repeatUntilDone: e.target.checked })} className="size-5" />
          Keep reminding them until it&apos;s done
        </label>
        {draft.repeatUntilDone ? (
          <div className="flex items-center gap-2">
            <label htmlFor={`${uid}-cap`} className="text-caption text-muted-foreground">
              At most this many times in one workout
            </label>
            <Input id={`${uid}-cap`} type="number" min={1} max={10} value={draft.repeatCap} onChange={(e) => set({ repeatCap: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} className="h-11 w-20 text-base" />
          </div>
        ) : (
          <p className="text-caption text-muted-foreground">Without this, a reminder comes up once per workout.</p>
        )}
      </div>

      {data.clients.length > 1 || !clientId ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-body font-semibold">Who is it for?</legend>
          {data.clients.length > 8 ? (
            <>
              <label htmlFor={`${uid}-find`} className="sr-only">
                Find a client
              </label>
              <Input id={`${uid}-find`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a client" className="h-11 text-base" />
            </>
          ) : null}
          <ul className="grid max-h-56 gap-1 overflow-y-auto rounded-xl border p-1">
            {shownClients.map((c) => (
              <li key={c.id}>
                <label htmlFor={`${uid}-c-${c.id}`} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted">
                  <input id={`${uid}-c-${c.id}`} type="checkbox" checked={clients.includes(c.id)} onChange={(e) => setClients((cur) => (e.target.checked ? [...cur, c.id] : cur.filter((x) => x !== c.id)))} className="size-5" />
                  <span className="text-body">{c.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">
            {clients.length} selected. Each client gets their own copy, and you review each answer on its own.
          </p>
        </fieldset>
      ) : null}

      <div className="grid gap-2 rounded-xl bg-muted/50 p-3">
        <label htmlFor={`${uid}-save`} className="flex min-h-11 items-center gap-3 text-body">
          <input id={`${uid}-save`} type="checkbox" checked={saveTemplate} onChange={(e) => setSaveTemplate(e.target.checked)} className="size-5" />
          Save as a template to use again
        </label>
        {saveTemplate ? (
          <>
            <label htmlFor={`${uid}-tname`} className="sr-only">
              Template name
            </label>
            <Input id={`${uid}-tname`} value={saveAs} onChange={(e) => setSaveAs(e.target.value)} maxLength={80} placeholder="Template name" className="h-11 text-base" />
          </>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-12 text-base" disabled={pending} aria-busy={pending}>
        {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <SendIcon aria-hidden />} {clients.length > 1 ? `Send to ${plural(clients.length, "client")}` : "Send request"}
      </Button>
    </form>
  );
}
