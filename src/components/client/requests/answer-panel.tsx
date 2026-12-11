"use client";

import { CameraIcon, ExternalLinkIcon, ImageIcon, Loader2Icon, SendIcon, VideoIcon, WebcamIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { BottomSheet } from "@/components/ds/bottom-sheet";
import { MediaQueueList } from "@/components/client/workout/media-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { recordRequestEvent, submitNumberAnswer, submitTextAnswer } from "@/lib/actions/requests";
import { ReplyRecorder } from "@/components/video/reply-recorder";
import { MEDIA_LIMITS } from "@/lib/config";
import type { ClientRequest } from "@/lib/requests/rules";
import { CANT_REASONS, TYPE_SPECS, type CantReason } from "@/lib/requests/spec";
import { cn } from "@/lib/utils";
import type { RequestUploads } from "./use-request-uploads";

type Surface = "today" | "exercise" | "workout" | "end_of_workout" | "finish" | "check_in";

/** "I can't right now": a few fixed reasons to tap. Nothing to type, and the coach just sees the reason. */
export function CantChips({ requestId, surface, sessionId = null, onDone }: { requestId: string; surface: Surface; sessionId?: string | null; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const pick = (reason: CantReason) =>
    start(async () => {
      await recordRequestEvent({ request_id: requestId, session_id: sessionId, kind: "cant", reason, surface });
      toast.success("Thanks. Your coach will see that, and nothing else is needed.");
      onDone();
    });
  if (!open)
    return (
      <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => setOpen(true)}>
        I can&apos;t right now, tell my coach why
      </Button>
    );
  return (
    <div role="group" aria-label="Why not right now?" className="grid gap-2">
      <p className="text-caption text-muted-foreground">Tap whatever fits:</p>
      <div className="flex flex-wrap gap-2">
        {CANT_REASONS.map((r) => (
          <Button key={r.key} type="button" variant="outline" size="sm" disabled={pending} onClick={() => pick(r.key)}>
            {r.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * Answering a request: record or choose a video, add a photo, write it, or enter a number, depending on what was asked. Photos
 * and videos go through the same private upload queue as workout media (progress, retry, waiting when there is no signal).
 */
export function AnswerPanel({
  request,
  uploads,
  surface,
  sessionId = null,
  onAnswered,
  online = true,
}: {
  request: ClientRequest;
  uploads: RequestUploads;
  surface: Surface;
  sessionId?: string | null;
  onAnswered?: (requestId: string) => void;
  online?: boolean;
}) {
  const router = useRouter();
  const uid = useId();
  const spec = TYPE_SPECS[request.type];
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<"kg" | "cm">("kg");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recorder, setRecorder] = useState(false);
  const [pending, start] = useTransition();

  const wantsVideo = spec.answers.includes("video");
  const wantsPhoto = spec.answers.includes("photo");
  const wantsMedia = wantsVideo || wantsPhoto;
  const accept = wantsVideo && wantsPhoto ? "image/*,video/*" : wantsVideo ? "video/*" : "image/*";
  const noun = wantsVideo && wantsPhoto ? "photo or video" : wantsVideo ? "video" : "photo";

  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) await uploads.add(f, request.id);
      void recordRequestEvent({ request_id: request.id, session_id: sessionId, kind: "started", surface });
    } finally {
      setBusy(false);
      if (camera.current) camera.current.value = "";
      if (library.current) library.current.value = "";
    }
  };

  const sendText = () =>
    start(async () => {
      setError(null);
      const res = await submitTextAnswer({ request_id: request.id, body: text });
      if (!res.ok) return setError(res.fieldErrors?.body?.[0] ?? res.message);
      toast.success("Sent to your coach");
      setText("");
      onAnswered?.(request.id);
      router.refresh();
    });

  const sendNumber = () =>
    start(async () => {
      setError(null);
      const res = await submitNumberAnswer({ request_id: request.id, value: value.replace(",", "."), unit });
      if (!res.ok) return setError(res.fieldErrors?.value?.[0] ?? res.message);
      toast.success("Sent to your coach");
      setValue("");
      onAnswered?.(request.id);
      router.refresh();
    });

  return (
    <div className="grid gap-4">
      {request.instructions ? <p className="whitespace-pre-wrap text-body">{request.instructions}</p> : null}
      {request.status === "needs_redo" ? (
        <p className="rounded-xl bg-muted/60 p-3 text-body">
          <span className="font-medium">Your coach would like another go.</span>
          {request.redoReason ? <span className="block whitespace-pre-wrap">{request.redoReason}</span> : null}
        </p>
      ) : null}
      {request.exampleUrl ? (
        <a href={request.exampleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium underline underline-offset-4">
          See an example <ExternalLinkIcon className="size-3.5" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}

      {wantsMedia ? (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-2">
            <input ref={camera} id={`${uid}-camera`} type="file" accept={accept} capture="environment" className="sr-only" aria-label={`Take a ${noun}`} onChange={(e) => void pick(e.target.files)} />
            <input ref={library} id={`${uid}-library`} type="file" accept={accept} className="sr-only" aria-label={`Choose a ${noun} from your library`} onChange={(e) => void pick(e.target.files)} />
            <Button type="button" className="h-12" disabled={busy} onClick={() => camera.current?.click()}>
              {busy ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : wantsVideo ? <VideoIcon aria-hidden /> : <CameraIcon aria-hidden />}
              {wantsVideo && !wantsPhoto ? "Record a video" : wantsPhoto && !wantsVideo ? "Take a photo" : "Take a photo or video"}
            </Button>
            <Button type="button" variant="outline" className="h-12" disabled={busy} onClick={() => library.current?.click()}>
              <ImageIcon aria-hidden /> Choose from library
            </Button>
            {wantsVideo ? (
              <Button type="button" variant="ghost" className="h-12" aria-expanded={recorder} onClick={() => setRecorder((open) => !open)}>
                <WebcamIcon aria-hidden /> Record in the app
              </Button>
            ) : null}
          </div>
          {recorder ? (
            <ReplyRecorder
              voice={false}
              maxSeconds={MEDIA_LIMITS.maxVideoSeconds}
              sendLabel="Use this video"
              onFile={async (file) => {
                await uploads.add(file, request.id);
                setRecorder(false);
                void recordRequestEvent({ request_id: request.id, session_id: sessionId, kind: "started", surface });
              }}
            />
          ) : null}
          {uploads.problem ? (
            <p role="alert" className="text-caption text-destructive">
              {uploads.problem}
            </p>
          ) : (
            <p className="text-micro text-muted-foreground">
              Private: only you and your coach. {wantsVideo ? `Videos up to ${MEDIA_LIMITS.maxVideoSeconds} seconds. ` : ""}It sends in the background, even with no signal.
            </p>
          )}
          <MediaQueueList queue={{ items: uploads.forRequest(request.id), retry: uploads.retry, discard: uploads.discard }} online={online} />
        </div>
      ) : null}

      {spec.answers.includes("text") ? (
        <div className="grid gap-1.5">
          <label htmlFor={`${uid}-text`} className="text-body font-medium">
            {wantsMedia ? "Or write it out" : "Your answer"}
          </label>
          <Textarea id={`${uid}-text`} value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={2000} className="text-base" />
          <Button type="button" className="h-11 w-fit" disabled={pending || text.trim() === ""} onClick={sendText}>
            {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <SendIcon aria-hidden />} Send to your coach
          </Button>
        </div>
      ) : null}

      {spec.answers.includes("number") ? (
        <div className="grid gap-1.5">
          <label htmlFor={`${uid}-num`} className="text-body font-medium">
            Your number
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Input id={`${uid}-num`} value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" className="h-11 w-28 text-base" placeholder={unit === "kg" ? "e.g. 81.4" : "e.g. 92"} />
            <label htmlFor={`${uid}-unit`} className="sr-only">
              Unit
            </label>
            <select id={`${uid}-unit`} value={unit} onChange={(e) => setUnit(e.target.value as "kg" | "cm")} className={cn("h-11 rounded-lg border border-input bg-transparent px-3 text-base")}>
              <option value="kg">kg</option>
              <option value="cm">cm</option>
            </select>
            <Button type="button" className="h-11" disabled={pending || value.trim() === ""} onClick={sendNumber}>
              {pending ? <Loader2Icon className="animate-spin motion-reduce:animate-none" aria-hidden /> : <SendIcon aria-hidden />} Send
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-body text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The answer panel in a sheet (used from Today and from inside a workout). */
export function AnswerSheet({ request, open, onOpenChange, ...rest }: { request: ClientRequest | null; open: boolean; onOpenChange: (o: boolean) => void } & Omit<React.ComponentProps<typeof AnswerPanel>, "request">) {
  return (
    <BottomSheet open={open && !!request} onOpenChange={onOpenChange} title={request?.title ?? "Request"} description={request ? TYPE_SPECS[request.type].label : undefined} className="md:max-w-xl">
      {request ? (
        <div className="grid gap-4 pb-2">
          <AnswerPanel request={request} {...rest} />
          <CantChips requestId={request.id} surface={rest.surface} sessionId={rest.sessionId} onDone={() => onOpenChange(false)} />
        </div>
      ) : null}
    </BottomSheet>
  );
}
