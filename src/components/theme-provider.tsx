"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/** `nonce` lets the small theme script (which stops a flash of the wrong theme) run under the page's Content Security Policy. */
export function ThemeProvider({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
      {children}
    </NextThemesProvider>
  );
}
