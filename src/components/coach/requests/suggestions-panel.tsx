"use client";

import { LightbulbIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { decideSuggestion } from "@/lib/actions/requests";
import type { Suggestion } from "@/lib/requests/suggest";
import { RequestButton } from "./request-sheet";

/**
 * Requests that might be worth asking for, with the reason. They are only ever suggestions: nothing is sent until you open one,
 * change it if you like, and press Send. They come from what you already know about the client, never from a photo or a video.
 */
export function SuggestionsPanel({ clientId, suggestions }: { clientId: string; suggestions: Suggestion[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (suggestions.length === 0) return null;
  return (
    <section aria-labelledby="suggested" className="grid gap-2 rounded-2xl bg-brand-soft p-4">
      <h2 id="suggested" className="flex items-center gap-2 text-headline text-brand-soft-foreground">
        <LightbulbIcon className="size-5" aria-hidden /> Worth asking for?
      </h2>
      <ul className="grid gap-3">
        {suggestions.map((s) => (
          <li key={s.key} className="grid gap-2 rounded-xl bg-card p-3">
            <p className="text-body font-medium">{s.draft.title}</p>
            <p className="text-caption text-muted-foreground">{s.reason}</p>
            <div className="flex flex-wrap gap-2">
              <RequestButton clientId={clientId} prefill={s.draft} suggestionKey={s.key} label="Review and send" variant="default" />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await decideSuggestion({ client_id: clientId, key: s.key, decision: "dismissed" });
                    if (!res.ok) return void toast.error(res.message);
                    router.refresh();
                  })
                }
              >
                Not now
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
