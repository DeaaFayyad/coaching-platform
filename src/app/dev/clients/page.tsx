import { notFound } from "next/navigation";
import { ClientsTable } from "@/components/coach/clients-table";
import type { ClientListItem } from "@/lib/data/clients";
import type { TableRow } from "@/lib/stats/client-table";

const c = (id: string, name: string, over: Partial<ClientListItem> = {}): ClientListItem => ({ id, full_name: name, email: `${name.split(" ")[0].toLowerCase()}@example.com`, status: "active", goal_text: "Lose 6 kg by March", goal_type: "lose", start_date: "2026-08-03", created_at: "2026-08-03T00:00:00Z", joined: true, tags: [], renewal_date: null, invite: null, ...over });
const spark = (from: number, step: number) => Array.from({ length: 14 }, (_, i) => Math.round((from + i * step + Math.sin(i) * 0.15) * 10) / 10);
const row = (clientId: string, over: Partial<TableRow>): TableRow => ({ clientId, spark: [], deltaKg: null, done: 0, planned: null, adherencePct: null, lastActiveDays: null, risk: null, ...over });

const CLIENTS = [c("1", "Mia Chen", { tags: ["morning", "knee"] }), c("2", "Olivia Park", { goal_text: "Build strength", goal_type: "gain" }), c("3", "Noah Smith"), c("4", "Priya Nair", { joined: false, invite: null }), c("5", "Jack Wu", { status: "paused" })];
const STATS = new Map<string, TableRow>([
  ["1", row("1", { spark: spark(80.2, -0.27), deltaKg: -3.5, done: 3, planned: 4, adherencePct: 75, lastActiveDays: 0, risk: { level: "low", score: 12 } })],
  ["2", row("2", { spark: spark(62, 0.08), deltaKg: 1, done: 1, planned: 3, adherencePct: 33, lastActiveDays: 6, risk: { level: "high", score: 71 } })],
  ["3", row("3", { spark: [90.1], deltaKg: null, done: 0, planned: 4, adherencePct: 0, lastActiveDays: 2, risk: { level: "medium", score: 44 } })],
  ["4", row("4", {})],
  ["5", row("5", { done: 2, lastActiveDays: 21 })],
]);

/** The Clients table with made-up data: weight trend, this week's training, last active and risk. No database. */
export default function ClientsPreview() {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEV_PREVIEWS !== "1") notFound();
  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">Clients</h1>
      <ClientsTable clients={CLIENTS} stats={STATS} />
    </main>
  );
}
