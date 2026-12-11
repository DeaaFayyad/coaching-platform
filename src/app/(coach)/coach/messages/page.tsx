import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquareIcon } from "lucide-react";
import { ThemeTags } from "@/components/coach/theme-tags";
import { Conversation } from "@/components/messaging/conversation";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { requireCoach } from "@/lib/auth/session";
import { getConversation, listThreads } from "@/lib/data/messages";
import { isNudgeKey, nudgeDraft } from "@/lib/messaging/nudges";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { uuidField } from "@/lib/validation/common";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ client?: string; draft?: string; message?: string; flag?: string }> }) {
  const ctx = await requireCoach();
  const query = await searchParams;
  const supabase = await createClient();
  const threads = await listThreads(supabase);
  const requested = query.client && uuidField.safeParse(query.client).success ? query.client : undefined;
  const selected = requested ? threads.find((t) => t.clientId === requested) : undefined;
  const conversation = selected ? await getConversation(supabase, selected.clientId, "coach") : null;
  // Arrived from a flag: find the words it matched (the coach's own session, so only what they may read) and mark that message.
  let highlight: { messageId: string; phrase: string | null } | undefined;
  if (selected && query.message && uuidField.safeParse(query.message).success && query.flag && uuidField.safeParse(query.flag).success) {
    const { data: flag } = await supabase.from("attention_flags").select("matched, via").eq("id", query.flag).eq("source_id", query.message).maybeSingle();
    if (flag) highlight = { messageId: query.message, phrase: flag.via === "text" ? flag.matched : null };
  }
  const initialDraft = selected && isNudgeKey(query.draft) ? nudgeDraft(query.draft, selected.clientName) : undefined;

  return (
    <>
      <PageHeader title="Messages" description="Your conversations with clients." />
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <section aria-label="Conversations" className={cn("min-h-0", selected && "hidden lg:block")}>
          {threads.length === 0 ? (
            <EmptyState icon={MessageSquareIcon} title="No clients yet" description="Once you add a client you can message them here." />
          ) : (
            <ul className="grid gap-1.5 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto">
              {threads.map((t) => (
                <li key={t.clientId}>
                  <Link
                    href={`/coach/messages?client=${t.clientId}`}
                    aria-current={selected?.clientId === t.clientId ? "true" : undefined}
                    className={cn("grid gap-0.5 rounded-xl border p-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", selected?.clientId === t.clientId ? "border-primary bg-primary/5" : "hover:bg-muted")}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate", t.unread > 0 ? "font-semibold" : "font-medium")}>{t.clientName}</span>
                      {t.unread > 0 ? (
                        <span className="flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold leading-5 text-primary-foreground">
                          <span aria-hidden>{t.unread}</span>
                          <span className="sr-only">{t.unread} unread</span>
                        </span>
                      ) : null}
                    </span>
                    <span className="truncate text-sm text-muted-foreground">{t.preview || "No messages yet"}</span>
                    <ThemeTags themes={t.themes} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Conversation" className={cn("flex h-[calc(100dvh-10rem)] min-h-96 flex-col rounded-xl border p-3 lg:h-[calc(100dvh-11rem)]", !selected && "hidden lg:flex")}>
          {selected && conversation ? (
            <>
              <div className="mb-2 flex items-center justify-between gap-2 border-b pb-2">
                <div className="flex items-center gap-2">
                  <Link href="/coach/messages" className="text-sm text-muted-foreground underline-offset-4 hover:underline lg:hidden">
                    ← All
                  </Link>
                  <h2 className="font-semibold">{selected.clientName}</h2>
                </div>
                <div className="flex flex-wrap justify-end gap-3 text-sm">
                  <Link href={`/coach/clients/${selected.clientId}/review`} className="underline-offset-4 hover:underline">
                    Record video reply
                  </Link>
                  <Link href={`/coach/clients/${selected.clientId}`} className="underline-offset-4 hover:underline">
                    Profile
                  </Link>
                  <Link href={`/coach/inbox?client=${selected.clientId}&filter=all`} className="underline-offset-4 hover:underline">
                    Check-ins
                  </Link>
                </div>
              </div>
              <Conversation key={selected.clientId} side="coach" clientId={selected.clientId} otherName={selected.clientName.split(" ")[0]} initial={conversation.messages} timeZone={ctx.profile.timezone} initialDraft={initialDraft} highlight={highlight} />
            </>
          ) : (
            <p className="m-auto text-sm text-muted-foreground">Choose a conversation.</p>
          )}
        </section>
      </div>
    </>
  );
}
