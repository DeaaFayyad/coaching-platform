/**
 * Applies supabase/migrations/*.sql to the database in DATABASE_URL, once each, in order.
 * Uses the same bookkeeping table as the Supabase CLI (supabase_migrations.schema_migrations),
 * so you can switch to `supabase db push` later without re-running anything.
 *
 *   npm run db:migrate
 */
 
import pg from "pg";
import { listMigrations } from "./lib/migrations";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add it to .env.local (Supabase > Project Settings > Database).");
    process.exit(1);
  }

  const local = /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
  const client = new pg.Client({
    connectionString: url,
    // Supabase presents its own CA; for a dev/ops script we accept it rather than require a CA bundle.
    ssl: local ? undefined : { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    await client.query(`
      create schema if not exists supabase_migrations;
      create table if not exists supabase_migrations.schema_migrations (
        version text primary key,
        statements text[],
        name text
      );
    `);
    const { rows } = await client.query<{ version: string }>("select version from supabase_migrations.schema_migrations");
    const applied = new Set(rows.map((r) => r.version));

    let count = 0;
    for (const m of listMigrations()) {
      if (applied.has(m.version)) continue;
      console.log(`Applying ${m.file} ...`);
      await client.query("begin");
      try {
        await client.query(m.sql);
        await client.query(
          "insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)",
          [m.version, m.name, [m.sql]],
        );
        await client.query("commit");
        count++;
      } catch (err) {
        await client.query("rollback");
        throw err;
      }
    }
    console.log(count === 0 ? "Database is up to date." : `Applied ${count} migration(s).`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
