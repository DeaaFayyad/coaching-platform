"use client";

import { LogOutIcon, MenuIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { logout } from "@/lib/actions/auth";
import { CommandMenu, type CommandClient } from "./command-menu";
import { SidebarNav } from "./sidebar-nav";

interface ShellProps {
  appName: string;
  displayName: string;
  clients: CommandClient[];
  children: React.ReactNode;
}

function UserFooter({ displayName }: { displayName: string }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t pt-3">
      <p className="truncate text-sm font-medium" title={displayName}>
        {displayName}
      </p>
      <div className="flex items-center">
        <ThemeToggle />
        <form action={logout}>
          <Button type="submit" variant="ghost" size="icon" aria-label="Log out">
            <LogOutIcon aria-hidden />
          </Button>
        </form>
      </div>
    </div>
  );
}

/** Coach shell: fixed sidebar on desktop, slide-over menu on small screens. */
export function CoachShell({ appName, displayName, clients, children }: ShellProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-background focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 border-r bg-sidebar p-3 lg:flex">
        <Link href="/coach" className="px-3 pt-1 text-lg font-semibold tracking-tight">
          {appName}
        </Link>
        <CommandMenu clients={clients} />
        <div className="flex-1">
          <SidebarNav />
        </div>
        <UserFooter displayName={displayName} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <MenuIcon aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col gap-4 p-3">
              <SheetHeader className="p-0 px-3 pt-1">
                <SheetTitle>{appName}</SheetTitle>
                <SheetDescription className="sr-only">Main navigation</SheetDescription>
              </SheetHeader>
              <CommandMenu clients={clients} />
              <div className="flex-1">
                <SidebarNav onNavigate={() => setOpen(false)} />
              </div>
              <UserFooter displayName={displayName} />
            </SheetContent>
          </Sheet>
          <Link href="/coach" className="font-semibold tracking-tight">
            {appName}
          </Link>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
