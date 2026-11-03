"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";

export function CopyButton({ value, label = "Copy link" }: { value: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    setState((await copyText(value)) ? "copied" : "failed");
    setTimeout(() => setState("idle"), 4000);
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={copy}>
        {state === "copied" ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        {state === "copied" ? "Copied" : label}
      </Button>
      {/* Said out loud and on screen when the browser won't let a page copy: the text above is already selected on focus. */}
      <span role="status" className={state === "failed" ? "basis-full text-xs text-muted-foreground" : "sr-only"}>
        {state === "failed" ? "Couldn't copy automatically. Select the link above and copy it." : state === "copied" ? "Link copied" : ""}
      </span>
    </>
  );
}
