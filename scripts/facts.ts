/**
 * npm run facts: numbers about this repository, counted from the repository itself, written between the `facts:start`
 * and `facts:end` comments in README.md, and in any note under private-notes/ that has them. Nothing there is typed by hand.
 *
 * It runs the whole test suite to count tests, and stops if anything fails, so a count is never published from a red run.
 * No keys, hosted database or network are needed: the table counts come from the real migrations applied in-process.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { createTestDb } from "../tests/rls/harness";
import { formatDMY, localDate } from "../src/lib/format/au";
import { listMigrations } from "./lib/migrations";

/** Local notes that git ignores, so the folder is usually not there. */
const PRIVATE_DIR = "private-notes";
const START = "<!-- facts:start (written by `npm run facts`; do not edit) -->";
const END = "<!-- facts:end -->";

interface VitestReport {
  testResults: { name: string; assertionResults: { status: string }[] }[];
}

function runTests() {
  const dir = mkdtempSync(join(tmpdir(), "facts-"));
  const file = join(dir, "vitest.json");
  console.log("Running the test suite to count it (a couple of minutes) ...");
  const run = spawnSync("npx", ["vitest", "run", "--reporter=json", `--outputFile=${file}`], { stdio: ["ignore", "ignore", "inherit"] });
  if (run.status !== 0) throw new Error("The tests did not all pass, so no numbers were written. Run `npm test` to see why.");
  const report = JSON.parse(readFileSync(file, "utf8")) as VitestReport;
  rmSync(dir, { recursive: true, force: true });

  const groups = { unit: 0, rls: 0, database: 0, skipped: 0, files: report.testResults.length };
  for (const result of report.testResults) {
    const path = relative(process.cwd(), result.name);
    const group = path.startsWith("tests/rls/") ? "rls" : path.startsWith("tests/") ? "database" : "unit";
    for (const a of result.assertionResults) {
      if (a.status === "passed") groups[group]++;
      else groups.skipped++;
    }
  }
  return groups;
}

interface ListedSuite {
  specs?: { tests: unknown[] }[];
  suites?: ListedSuite[];
}

function countEndToEnd(): number {
  const out = execFileSync("npx", ["playwright", "test", "--list", "--reporter=json"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const report = JSON.parse(out.slice(out.indexOf("{"))) as { suites: ListedSuite[] };
  const count = (s: ListedSuite): number => (s.specs ?? []).reduce((n, spec) => n + spec.tests.length, 0) + (s.suites ?? []).reduce((n, child) => n + count(child), 0);
  return report.suites.reduce((n, s) => n + count(s), 0);
}

async function readSchema() {
  const db = await createTestDb();
  const one = async (sql: string) => Number((await db.query<{ n: string | number }>(sql)).rows[0].n);
  const tables = "from pg_class c join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relkind in ('r', 'p')";
  const facts = {
    migrations: listMigrations().length,
    tables: await one(`select count(*) as n ${tables}`),
    protected: await one(`select count(*) as n ${tables} and c.relrowsecurity`),
    policies: await one("select count(*) as n from pg_policies where schemaname in ('public', 'storage')"),
    exercises: await one("select count(*) as n from public.exercises where owner_coach_id is null"),
  };
  await db.close();
  return facts;
}

/** Non-blank lines in tracked files, so build output, dependencies and local files can never be counted. */
function countLines() {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const lines = { app: 0, tests: 0, sql: 0, scripts: 0 };
  let pages = 0;
  let handlers = 0;
  for (const file of files) {
    if (/^src\/app\/(?!dev\/).*page\.tsx$/.test(file) || file === "src/app/page.tsx") pages++;
    if (/^src\/app\/.*route\.ts$/.test(file)) handlers++;
    let group: keyof typeof lines;
    if (/\.sql$/.test(file) && file.startsWith("supabase/")) group = "sql";
    else if (!/\.(ts|tsx|css|mjs|cjs|js|sql)$/.test(file)) continue;
    else if (/^(tests|e2e)\/|\.test\.tsx?$|^src\/test\//.test(file)) group = "tests";
    else if (file.startsWith("scripts/")) group = "scripts";
    else if (file.startsWith("src/") && file !== "src/lib/db/types.ts") group = "app";
    else if (file === "public/sw.js") group = "app";
    else continue;
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue; // tracked but deleted and not yet committed
    }
    lines[group] += text.split("\n").filter((l) => l.trim() !== "").length;
  }
  return { lines, pages, handlers };
}

const n = (value: number) => value.toLocaleString("en-AU");

async function main() {
  const tests = runTests();
  const e2e = countEndToEnd();
  const schema = await readSchema();
  const code = countLines();
  const total = tests.unit + tests.rls + tests.database;

  const block = [
    START,
    "",
    "| What | Count |",
    "| --- | --- |",
    `| Automated tests that pass | **${n(total)}** in ${n(tests.files)} files (${n(tests.skipped)} skipped) |`,
    `| of which unit tests | ${n(tests.unit)} |`,
    `| of which row-level security tests (in-process Postgres) | ${n(tests.rls)} |`,
    `| of which other database-backed tests (seed data, video pipeline) | ${n(tests.database)} |`,
    `| End-to-end browser tests (need a database; not in CI) | ${n(e2e)} |`,
    `| Database migrations | ${n(schema.migrations)} |`,
    `| Tables with row-level security | **${n(schema.protected)} of ${n(schema.tables)}** (${n(schema.policies)} policies, storage included) |`,
    `| Pages / API route handlers | ${n(code.pages)} / ${n(code.handlers)} |`,
    `| Exercises created by the migrations | ${n(schema.exercises)} (\`npm run import:exercises\` adds an open dataset) |`,
    `| Lines of code, non-blank, tracked files | ${n(code.lines.app)} app, ${n(code.lines.tests)} tests, ${n(code.lines.sql)} SQL, ${n(code.lines.scripts)} scripts |`,
    "",
    `Counted on ${formatDMY(localDate(new Date(), "Australia/Sydney"))}. Regenerate with \`npm run facts\`.`,
    "",
    END,
  ].join("\n");

  const notes = existsSync(PRIVATE_DIR) ? readdirSync(PRIVATE_DIR).filter((f) => f.endsWith(".md")).map((f) => join(PRIVATE_DIR, f)) : [];
  for (const target of ["README.md", ...notes.filter((f) => readFileSync(f, "utf8").includes(START))]) {
    const text = readFileSync(target, "utf8");
    const from = text.indexOf(START);
    const to = text.indexOf(END);
    if (from < 0 || to < from) throw new Error(`${target} has no facts:start / facts:end comments to write between.`);
    writeFileSync(target, text.slice(0, from) + block + text.slice(to + END.length));
    console.log(`Updated ${target}`);
  }
  console.log(block);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
