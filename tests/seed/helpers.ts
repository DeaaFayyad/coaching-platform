import type { PGlite } from "@electric-sql/pglite";
import { COACH, DEMO_CLIENTS, clientEmail } from "../../scripts/seed/identity";
import { stableId } from "../../scripts/seed/training";

export const COACH_ID = stableId("coach");
export const clientId = (slug: string) => stableId("client", slug);
export const profileId = (slug: string) => stableId("profile", slug);

/** Multi-row insert, grouping rows by their column set so omitted columns keep their DB defaults. */
export async function insertRows(db: PGlite, table: string, rows: object[]) {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const raw of rows as Record<string, unknown>[]) {
    // Like the real client, leave out keys whose value is undefined so the column keeps its default.
    const row = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== undefined));
    const key = Object.keys(row).sort().join(",");
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const [key, group] of groups) {
    const cols = key.split(",");
    for (let i = 0; i < group.length; i += 400) {
      const chunk = group.slice(i, i + 400);
      const params: unknown[] = [];
      const tuples = chunk.map(
        (row) =>
          `(${cols
            .map((c) => {
              const v = row[c];
              // Arrays of plain values are Postgres arrays (smallint[]); anything containing objects is jsonb.
              const plainArray = Array.isArray(v) && v.every((x) => x === null || typeof x !== "object");
              params.push(plainArray ? `{${(v as unknown[]).join(",")}}` : v !== null && typeof v === "object" ? JSON.stringify(v) : (v ?? null));
              return `$${params.length}`;
            })
            .join(",")})`,
      );
      await db.query(`insert into public.${table} (${cols.join(",")}) values ${tuples.join(",")}`, params);
    }
  }
}

/** The coach and the eight demo clients, as the identity seed creates them. */
export async function loadIdentity(db: PGlite) {
  await db.exec(`
    insert into auth.users (id, email) values ('${COACH_ID}', '${COACH.email}');
    insert into public.profiles (id, role, full_name, email) values ('${COACH_ID}', 'coach', 'Coach', '${COACH.email}');
    insert into public.coaches (id) values ('${COACH_ID}');
  `);
  const clients: Record<string, { clientId: string; profileId: string; archetype: (typeof DEMO_CLIENTS)[number]["archetype"]; startDate: string }> = {};
  for (const c of DEMO_CLIENTS) {
    const name = c.fullName.replace(/'/g, "''");
    await db.exec(`
      insert into auth.users (id, email) values ('${profileId(c.slug)}', '${clientEmail(c.slug)}');
      insert into public.profiles (id, role, full_name, email) values ('${profileId(c.slug)}', 'client', '${name}', '${clientEmail(c.slug)}');
      insert into public.clients (id, coach_id, profile_id, full_name, email, start_date)
        values ('${clientId(c.slug)}', '${COACH_ID}', '${profileId(c.slug)}', '${name}', '${clientEmail(c.slug)}', '2026-01-01');
    `);
    clients[c.slug] = { clientId: clientId(c.slug), profileId: profileId(c.slug), archetype: c.archetype, startDate: "2026-01-01" };
  }
  return clients;
}
