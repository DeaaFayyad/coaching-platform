"use client";

import dynamic from "next/dynamic";

/** Reads the device and local storage, so it renders in the browser only (no server/client mismatch). */
export const InstallPromptLoader = dynamic(() => import("./install-prompt").then((m) => m.InstallPrompt), { ssr: false });
