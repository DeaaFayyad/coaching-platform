"use client";

import { ImageIcon, Loader2Icon, SendIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Highlighted } from "@/components/shared/highlighted";
import { Button } from "@/components/ui/button";
import { ToneHint } from "@/components/ai/tone-hint";
import { Textarea } from "@/components/ui/textarea";
import { fetchNewMessages, markConversationRead, sendMessage } from "@/lib/actions/messages";
import { ATTACHMENT_BUCKET } from "@/lib/data/messages-constants";
import type { MessageView } from "@/lib/data/messages";
import { localDate } from "@/lib/format/au";
import { ImageError, reencodeImage } from "@/lib/images/reencode";
import { createClient } from "@/lib/supabase/browser";
import { cn } from "@/lib/utils";

interface Props {
  side: "coach" | "client";
  clientId: string;
  otherName: string;
  initial: MessageView[];
  timeZone: string;
  /** Shown under the box. */
  footnote?: React.ReactNode;
  /** Text to start the box with (a coach reads it, edits it and sends it). */
  initialDraft?: string;
  /** A message to scroll to and mark (arriving from a safety flag), with the words that were matched in it. */
  highlight?: { messageId: string; phrase: string | null };
}

const FALLBACK_POLL_MS = 20_000;
const merge = (current: MessageView[], incoming: MessageView[]) => {
  const seen = new Set(current.map((m) => m.id));
  const added = incoming.filter((m) => !seen.has(m.id));
  return added.length === 0 ? current : [...current, ...added].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};

export function Conversation({ side, clientId, otherName, initial, timeZone, footnote, initialDraft, highlight }: Props) {
  const [messages, setMessages] = useState<MessageView[]>(initial);
  const [draft, setDraft] = useState(initialDraft ?? "");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [sending, startSending] = useTransition();
  const [live, setLive] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const latest = useRef<string>(initial[initial.length - 1]?.createdAt ?? new Date(0).toISOString());
  // A coach says which client; a client is always themselves (the server ignores any id they send).
  const clientArg = useMemo(() => (side === "coach" ? { client_id: clientId } : {}), [side, clientId]);

  const markRead = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    await markConversationRead(clientArg);
  }, [clientArg]);

  const sync = useCallback(async () => {
    const res = await fetchNewMessages({ ...clientArg, after: latest.current });
    if (!res.ok || res.data.length === 0) return;
    setMessages((m) => merge(m, res.data));
    if (res.data.some((x) => !x.fromMe)) void markRead();
  }, [clientArg, markRead]);

  useEffect(() => {
    latest.current = messages[messages.length - 1]?.createdAt ?? latest.current;
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  // Arrived from a safety flag: bring that message into view (after the scroll to the newest one above).
  useEffect(() => {
    if (highlight) document.getElementById(`message-${highlight.messageId}`)?.scrollIntoView({ block: "center" });
  }, [highlight]);

  // Read receipts: opening the conversation reads it; coming back to the tab does too.
  useEffect(() => {
    if (initial.some((m) => !m.fromMe && !m.readAt)) void markRead();
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [initial, markRead, sync]);

  // Live updates. Realtime only says "something changed"; the content is fetched through the normal checked path.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`conversation:${clientId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `client_id=eq.${clientId}` }, () => void sync())
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [clientId, sync]);

  // If realtime isn't connected, quietly poll instead so the conversation still works.
  useEffect(() => {
    if (live) return;
    const t = window.setInterval(() => void sync(), FALLBACK_POLL_MS);
    return () => window.clearInterval(t);
  }, [live, sync]);

  async function attach(file: File) {
    try {
      const blob = await reencodeImage(file); // strips location/device metadata before upload
      setPhoto((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return { blob, url: URL.createObjectURL(blob) };
      });
    } catch (e) {
      toast.error(e instanceof ImageError ? e.message : "We couldn't process that photo.");
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  function send() {
    const body = draft.trim();
    if (sending || (body === "" && !photo)) return;
    startSending(async () => {
      let attachment_path: string | undefined;
      if (photo) {
        const path = `${clientId}/${crypto.randomUUID()}.jpg`;
        const { error } = await createClient().storage.from(ATTACHMENT_BUCKET).upload(path, photo.blob, { contentType: "image/jpeg", upsert: false });
        if (error) {
          toast.error("The photo didn't upload. Check your connection and try again.");
          return;
        }
        attachment_path = path;
      }
      const res = await sendMessage({ ...clientArg, body, attachment_path });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setMessages((m) => merge(m, [res.data]));
      setDraft("");
      if (photo) URL.revokeObjectURL(photo.url);
      setPhoto(null);
    });
  }

  const lastMineIndex = messages.map((m) => m.fromMe).lastIndexOf(true);
  const today = localDate(new Date(), timeZone);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-1 py-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50" tabIndex={0} role="log" aria-label={`Conversation with ${otherName}`} aria-live="polite">
        {messages.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No messages yet. Say hello to {otherName}.</p> : null}
        <ul className="grid gap-1.5">
          {messages.map((m, i) => {
            const day = localDate(m.createdAt, timeZone);
            const showDay = i === 0 || localDate(messages[i - 1].createdAt, timeZone) !== day;
            return (
              <li key={m.id} id={`message-${m.id}`} className="grid scroll-mt-16 gap-1.5">
                {showDay ? <p className="py-2 text-center text-xs text-muted-foreground">{day === today ? "Today" : new Intl.DateTimeFormat("en-AU", { weekday: "short", day: "numeric", month: "short", timeZone }).format(new Date(m.createdAt))}</p> : null}
                <div className={cn("flex", m.fromMe ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm", m.fromMe ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-muted")}>
                    {m.attachmentUrl ? (
                      <a href={m.attachmentUrl} target="_blank" rel="noopener noreferrer" className="mb-1 block">
                        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                        <img src={m.attachmentUrl} alt={`Photo from ${m.fromMe ? "you" : otherName}`} className="max-h-64 rounded-lg object-cover" loading="lazy" />
                      </a>
                    ) : null}
                    {m.body ? <p className="whitespace-pre-wrap break-words">{highlight?.messageId === m.id && highlight.phrase ? <Highlighted text={m.body} phrases={[highlight.phrase]} /> : m.body}</p> : null}
                    <p className={cn("mt-0.5 text-[11px]", m.fromMe ? "text-primary-foreground" : "text-muted-foreground")}>
                      {new Intl.DateTimeFormat("en-AU", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(m.createdAt))}
                      {m.fromMe && i === lastMineIndex && m.readAt ? " · Seen" : ""}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div ref={bottom} />
      </div>

      <div className="grid gap-2 border-t pt-3">
        {photo ? (
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={photo.url} alt="Photo to send" className="size-16 rounded-lg object-cover" />
            <Button type="button" variant="ghost" size="sm" onClick={() => setPhoto(null)}>
              <XIcon aria-hidden /> Remove
            </Button>
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <input ref={fileInput} type="file" accept="image/*" className="sr-only" aria-label="Attach a photo" onChange={(e) => e.target.files?.[0] && void attach(e.target.files[0])} />
          <Button type="button" variant="outline" size="icon-lg" aria-label="Attach a photo" onClick={() => fileInput.current?.click()}>
            <ImageIcon aria-hidden />
          </Button>
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder={`Message ${otherName}`}
            aria-label={`Message ${otherName}`}
            className="max-h-32 min-h-11 flex-1 resize-none text-base"
          />
          <Button type="button" size="icon-lg" onClick={send} disabled={sending || (draft.trim() === "" && !photo)} aria-label="Send message" aria-busy={sending}>
            {sending ? <Loader2Icon className="animate-spin" aria-hidden /> : <SendIcon aria-hidden />}
          </Button>
        </div>
        {side === "coach" ? <ToneHint text={draft} /> : null}
        {footnote ? <div className="text-xs text-muted-foreground">{footnote}</div> : null}
      </div>
    </div>
  );
}
