import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(here, "../../supabase/migrations");

export interface MigrationFile {
  /** Leading timestamp, e.g. "20261101000100". */
  version: string;
  name: string;
  file: string;
  sql: string;
}

/** Migration files in apply order. Plain SQL, compatible with `supabase db push`. */
export function listMigrations(dir: string = MIGRATIONS_DIR): MigrationFile[] {
  return fs
    .readdirSync(dir)
    .filter((f) => /^\d{14}_.+\.sql$/.test(f))
    .sort()
    .map((f) => {
      const [version, ...rest] = f.replace(/\.sql$/, "").split("_");
      return {
        version,
        name: rest.join("_"),
        file: f,
        sql: fs.readFileSync(path.join(dir, f), "utf8"),
      };
    });
}
