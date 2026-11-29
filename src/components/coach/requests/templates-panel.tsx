"use client";

import { Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteRequestTemplate } from "@/lib/actions/requests";
import type { TemplateItem } from "@/lib/data/requests";
import { BUILTIN_TEMPLATES, DUE_KINDS, REMINDER_MODES, TYPE_SPECS, isRequestType, type RequestDraft } from "@/lib/requests/spec";
import { RequestButton } from "./request-sheet";
import { useConfirm } from "@/components/shared/confirm";

const toDraft = (t: TemplateItem): Partial<RequestDraft> => ({
  type: isRequestType(t.type) ? t.type : "custom",
  title: t.title,
  instructions: t.instructions,
  exerciseLabel: t.exerciseLabel,
  exampleUrl: t.exampleUrl ?? "",
  dueKind: (DUE_KINDS as readonly string[]).includes(t.dueKind) ? (t.dueKind as RequestDraft["dueKind"]) : "no_rush",
  reminderMode: (REMINDER_MODES as readonly string[]).includes(t.reminderMode) ? (t.reminderMode as RequestDraft["reminderMode"]) : "today_screen",
  repeatUntilDone: t.repeatUntilDone,
  repeatCap: t.repeatCap,
});

/** The ready-made and saved templates: pick one to send it to one or several clients. */
export function TemplatesPanel({ templates }: { templates: TemplateItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const confirm = useConfirm();
  return (
    <ul className="grid divide-y rounded-2xl bg-card ring-1 ring-foreground/10">
      {BUILTIN_TEMPLATES.map((t) => (
        <li key={t.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
          <span className="grid min-w-0 flex-1">
            <span className="truncate text-body font-medium">{t.name}</span>
            <span className="truncate text-caption text-muted-foreground">Ready-made · {TYPE_SPECS[t.draft.type].label}</span>
          </span>
          <RequestButton label="Send" prefill={t.draft} libraryName={t.libraryName} templateId={t.id} />
        </li>
      ))}
      {templates.map((t) => (
        <li key={t.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
          <span className="grid min-w-0 flex-1">
            <span className="truncate text-body font-medium">{t.name}</span>
            <span className="truncate text-caption text-muted-foreground">Yours · {isRequestType(t.type) ? TYPE_SPECS[t.type].label : "Request"}</span>
          </span>
          <RequestButton label="Send" prefill={toDraft(t)} templateId={t.id} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Delete the template ${t.name}`}
            disabled={pending}
            onClick={async () => {
              if (!(await confirm({ title: `Delete the template "${t.name}"?`, description: "Requests already sent are not affected.", confirmLabel: "Delete" }))) return;
              start(async () => {
                const res = await deleteRequestTemplate({ template_id: t.id });
                if (!res.ok) return void toast.error(res.message);
                toast.success("Template deleted");
                router.refresh();
              });
            }}
          >
            <Trash2Icon aria-hidden />
          </Button>
        </li>
      ))}
    </ul>
  );
}
