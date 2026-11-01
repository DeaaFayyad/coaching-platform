"use client";

import { SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { COACH_NAV } from "./nav";

export interface CommandClient {
  id: string;
  full_name: string;
}

/** ⌘K / Ctrl+K: jump to any page or client without touching the mouse. */
export function CommandMenu({ clients }: { clients: CommandClient[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} className="w-full justify-start gap-2 text-muted-foreground" aria-label="Search and jump to (Command K)">
        <SearchIcon aria-hidden />
        <span className="flex-1 text-left">Jump to…</span>
        <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[10px] sm:inline">⌘K</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <Command>
          <CommandInput placeholder="Jump to a page or client…" />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup heading="Pages">
              {COACH_NAV.map((item) => (
                <CommandItem key={item.href} value={`page ${item.label}`} onSelect={() => go(item.href)}>
                  <item.icon aria-hidden /> {item.label}
                </CommandItem>
              ))}
            </CommandGroup>
            {clients.length > 0 ? (
              <CommandGroup heading="Clients">
                {clients.map((c) => (
                  <CommandItem key={c.id} value={`client ${c.full_name}`} onSelect={() => go(`/coach/clients/${c.id}`)}>
                    {c.full_name}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
