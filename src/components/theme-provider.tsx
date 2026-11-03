"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * `nonce` lets the small theme script (which stops a flash of the wrong theme) run under the page's Content Security Policy.
 * `defaultTheme` is what a person gets until they choose: the client app starts dark (it is used mid-workout, often in dim
 * light), everything else follows the device.
 */
export function ThemeProvider({ children, nonce, defaultTheme = "system" }: { children: React.ReactNode; nonce?: string; defaultTheme?: "system" | "dark" | "light" }) {
  return (
    <NextThemesProvider attribute="class" defaultTheme={defaultTheme} enableSystem disableTransitionOnChange nonce={nonce}>
      {children}
    </NextThemesProvider>
  );
}
