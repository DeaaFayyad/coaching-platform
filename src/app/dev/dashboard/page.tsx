import { notFound } from "next/navigation";
import { TodayDashboardView } from "@/components/coach/today-dashboard";
import type { TodayDashboard } from "@/lib/data/dashboard";

const TODAY = "2026-11-04";
const TZ = "Australia/Sydney";

/** Made-up coach dashboard: the flag excerpts, grouped missed check-ins, theme tags and first-month nudges, for checking the design with no database. */
const D: TodayDashboard = {
  counts: { new: 2, followUp: 1, missed: 3 },
  attention: [
    {
      id: "f1", clientId: "c-olivia", clientName: "Olivia Brown", category: "disordered_eating", sourceType: "check_in", sourceId: "ci-1", createdAt: "2026-10-26T09:12:00Z", via: "text", matched: "bingeing",
      context: { aiReason: null, where: "Check-in answer: What was hard this week?", excerpt: { before: "…Honestly I've been ", match: "bingeing", after: " at night after work and feeling awful about it. I hate my body right now…" }, href: "/coach/inbox?filter=all&open=ci-1&flag=f1", openLabel: "Open check-in" },
    },
    {
      id: "f2", clientId: "c-olivia", clientName: "Olivia Brown", category: "other", sourceType: "journal", sourceId: "j-1", createdAt: "2026-11-02T09:15:00Z", via: "request", matched: "asked for help",
      context: { aiReason: null, where: "They asked you to check in with them", excerpt: null, href: "/coach/messages?client=c-olivia", openLabel: "Message" },
    },
    {
      id: "f4", clientId: "c-olivia", clientName: "Olivia Brown", category: "other", sourceType: "check_in", sourceId: "ci-2", createdAt: "2026-11-03T10:58:00Z", via: "ai", matched: null,
      context: { aiReason: "Mentions chest tightness when she walks up the hill, which a person should hear about.", where: "AI-detected, from the check-in answer: Anything else?", excerpt: { before: "…Work is fine. ", match: "My chest gets tight walking up the hill to the station", after: " but I think it's just unfit…" }, href: "/coach/inbox?filter=all&open=ci-2&flag=f4", openLabel: "Open check-in" },
    },
    {
      id: "f5", clientId: "c-noah", clientName: "Noah Kelly", category: "injury", sourceType: "check_in", sourceId: "ci-3", createdAt: "2026-10-29T08:20:00Z", via: "ai", matched: null,
      context: { aiReason: null, where: "AI-detected, from this check-in", excerpt: null, href: "/coach/inbox?filter=all&open=ci-3&flag=f5", openLabel: "Open check-in" },
    },
    {
      id: "f3", clientId: "c-noah", clientName: "Noah Kelly", category: "injury", sourceType: "message", sourceId: "m-1", createdAt: "2026-11-03T05:40:00Z", via: "text", matched: "sharp pain",
      context: { aiReason: null, where: "Message", excerpt: { before: "Tweaked my lower back deadlifting on Friday, ", match: "sharp pain", after: " when I bend over…" }, href: "/coach/messages?client=c-noah&message=m-1&flag=f3", openLabel: "Open message" },
    },
  ],
  atRisk: [
    { clientId: "c-olivia", scoredOn: TODAY, score: 71, level: "high", reason: "Missed 3 of the last 3 check-ins, and logged food on 2 of the last 7 days", signals: [] as never, name: "Olivia Brown", unreadMessages: 1, aiReason: null, themes: ["stress", "sleep"] },
    { clientId: "c-mia", scoredOn: TODAY, score: 38, level: "medium", reason: "No message from them for 9 days", signals: [] as never, name: "Mia Thompson", unreadMessages: 1, aiReason: null, themes: ["injury", "sleep"] },
  ],
  riskCoverage: { onTrack: 4, notJoined: 0, notShown: 0 },
  toReview: [],
  missedCheckIns: [
    { clientId: "c-olivia", clientName: "Olivia Brown", dates: ["2026-10-26", "2026-10-19", "2026-10-12"] },
    { clientId: "c-noah", clientName: "Noah Kelly", dates: ["2026-10-26"] },
  ],
  quiet: [],
  unread: [{ clientId: "c-mia", name: "Mia Thompson", count: 1 }],
  upcoming: [],
  activeClients: 8,
  ai: { available: false },
  digestDrafts: 0,
  celebrate: [],
  earlyJourney: [{ clientId: "c-chloe", name: "Chloe Nguyen", daysIn: 10, missing: ["hasn't sent a check-in"] }],
  recapsDue: [],
};

export default function DashboardPreview() {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <TodayDashboardView d={D} today={TODAY} fullName="Jordan Hayes" timeZone={TZ} />
    </main>
  );
}
