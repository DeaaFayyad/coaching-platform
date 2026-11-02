import type { MetadataRoute } from "next";
import { appName } from "@/lib/env";

/**
 * The installable-app manifest (D-101). Neutral on purpose: the coach's own colour and logo are applied inside the
 * client app (white-label, D-041), but an installed icon is the same for everyone because a manifest can't depend on
 * who is looking at it.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: appName(),
    short_name: appName().slice(0, 12),
    description: "Your coach, your plan and your progress in one place.",
    start_url: "/", // signed-in users are sent to their own home
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "en-AU",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
