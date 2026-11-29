"use client";

import { AlertDialog, Dialog } from "radix-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * The app's own "are you sure?" and "what should it be called?", in place of the browser's (which freezes the page, cannot be
 * styled, and is banned by lint). Focus stays inside, Escape and the way-out button both mean no, the way out is focused first,
 * and focus goes back to whatever opened it.
 */
export interface ConfirmOptions {
  title: string;
  description?: string;
  /** The button that does it, as a verb: "Discard", "Delete", "Send anyway". */
  confirmLabel: string;
  /** The way out. */
  cancelLabel?: string;
  /** Red, for something that removes. On by default. */
  destructive?: boolean;
}

export interface PromptOptions {
  title: string;
  label: string;
  defaultValue?: string;
  confirmLabel: string;
  cancelLabel?: string;
  maxLength?: number;
}

type Request =
  | { kind: "confirm"; options: ConfirmOptions; resolve: (answer: boolean) => void }
  | { kind: "prompt"; options: PromptOptions; resolve: (answer: string | null) => void };

interface Api {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  prompt: (options: PromptOptions) => Promise<string | null>;
}

const Context = createContext<Api | null>(null);

function useApi(): Api {
  const api = useContext(Context);
  if (!api) throw new Error("ConfirmProvider is missing above this component.");
  return api;
}

/** Resolves to true only if the person pressed the button that does it. */
export const useConfirm = () => useApi().confirm;
/** Resolves to the trimmed text, or null if they backed out or left it empty. */
export const usePrompt = () => useApi().prompt;

/**
 * For the submit button of a server-action form: holds the submit, asks, and sends the form only if they agree.
 * `before` runs just before it is sent.
 */
export function useConfirmSubmit() {
  const confirm = useConfirm();
  return useCallback(
    async (event: MouseEvent<HTMLButtonElement>, options: ConfirmOptions, before?: () => void) => {
      event.preventDefault();
      const form = event.currentTarget.form;
      if (!(await confirm(options))) return;
      before?.();
      form?.requestSubmit();
    },
    [confirm],
  );
}

/** A solid red with white text: the tinted "destructive" button is too faint to read on a dark dialog. */
const danger = "h-11 bg-red-700 text-white hover:bg-red-800 focus-visible:ring-red-500/50 sm:h-9";

const overlay = "fixed inset-0 z-[60] bg-black/40 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none";
const panel =
  "fixed top-1/2 left-1/2 z-[60] grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none";

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const current = useRef<Request | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  /** Answers whatever is open, once. */
  const settle = useCallback((answer: boolean, text = "") => {
    const r = current.current;
    current.current = null;
    setOpen(false);
    if (!r) return;
    if (r.kind === "confirm") r.resolve(answer);
    else r.resolve(answer && text.trim() !== "" ? text.trim() : null);
  }, []);

  const show = useCallback(
    (next: Request) => {
      settle(false);
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      current.current = next;
      setRequest(next);
      setOpen(true);
    },
    [settle],
  );

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => show({ kind: "confirm", options, resolve })), [show]);
  const prompt = useCallback((options: PromptOptions) => new Promise<string | null>((resolve) => show({ kind: "prompt", options, resolve })), [show]);
  const value = useMemo<Api>(() => ({ confirm, prompt }), [confirm, prompt]);

  // Leaving the page with a question open answers it "no".
  useEffect(() => () => settle(false), [settle]);

  const back = (event: Event) => {
    event.preventDefault();
    opener.current?.focus();
  };

  return (
    <Context.Provider value={value}>
      {children}
      {request?.kind === "confirm" ? (
        <AlertDialog.Root open={open} onOpenChange={(next) => !next && settle(false)}>
          <AlertDialog.Portal>
            <AlertDialog.Overlay className={overlay} />
            <AlertDialog.Content className={panel} onCloseAutoFocus={back}>
              <div className="grid gap-2">
                <AlertDialog.Title className="font-heading text-base font-medium">{request.options.title}</AlertDialog.Title>
                <AlertDialog.Description className={request.options.description ? "whitespace-pre-line text-muted-foreground" : "sr-only"}>{request.options.description ?? request.options.title}</AlertDialog.Description>
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <AlertDialog.Cancel asChild>
                  <Button type="button" variant="outline" className="h-11 sm:h-9">
                    {request.options.cancelLabel ?? "Keep"}
                  </Button>
                </AlertDialog.Cancel>
                <Button type="button" className={request.options.destructive === false ? "h-11 sm:h-9" : danger} onClick={() => settle(true)}>
                  {request.options.confirmLabel}
                </Button>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ) : request?.kind === "prompt" ? (
        <Dialog.Root open={open} onOpenChange={(next) => !next && settle(false)}>
          <Dialog.Portal>
            <Dialog.Overlay className={overlay} />
            <Dialog.Content className={panel} onCloseAutoFocus={back} aria-describedby={undefined}>
              <PromptForm options={request.options} onDone={(text) => settle(text !== null, text ?? "")} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      ) : null}
    </Context.Provider>
  );
}

function PromptForm({ options, onDone }: { options: PromptOptions; onDone: (text: string | null) => void }) {
  const [text, setText] = useState(options.defaultValue ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // A dialog's form must not also submit whatever form it was opened from.
    e.stopPropagation();
    if (text.trim() !== "") onDone(text);
  };
  return (
    <form onSubmit={submit} className="grid gap-4">
      <Dialog.Title className="font-heading text-base font-medium">{options.title}</Dialog.Title>
      <div className="grid gap-1.5">
        <Label htmlFor="app-prompt">{options.label}</Label>
        <Input id="app-prompt" value={text} onChange={(e) => setText(e.target.value)} maxLength={options.maxLength ?? 60} onFocus={(e) => e.currentTarget.select()} className="h-11 text-base" autoComplete="off" />
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => onDone(null)}>
          {options.cancelLabel ?? "Cancel"}
        </Button>
        <Button type="submit" className="h-11 sm:h-9" disabled={text.trim() === ""}>
          {options.confirmLabel}
        </Button>
      </div>
    </form>
  );
}
