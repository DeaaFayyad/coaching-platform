/**
 * Generates src/lib/db/types.ts (a Supabase-style `Database` type plus runtime enum `Constants`)
 * by applying every migration to an in-process Postgres and introspecting the result.
 * Needs no Docker, database or network. Re-run after changing a migration:
 *
 *   npm run db:types
 */
 
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listMigrations } from "./lib/migrations";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, "../src/lib/db/types.ts");
const SHIM = path.resolve(here, "../tests/rls/shim.sql");

interface ColRow {
  table_name: string;
  column_name: string;
  typname: string;
  typtype: string;
  elem_typname: string | null;
  elem_typtype: string | null;
  not_null: boolean;
  has_default: boolean;
}

const NUMBER_TYPES = new Set(["int2", "int4", "int8", "float4", "float8", "numeric", "oid"]);
const STRING_TYPES = new Set([
  "text", "varchar", "bpchar", "char", "name", "uuid", "citext",
  "timestamptz", "timestamp", "date", "time", "timetz", "interval", "bytea",
]);

function tsScalar(typname: string, typtype: string): string {
  if (typtype === "e") return `Database["public"]["Enums"]["${typname}"]`;
  if (NUMBER_TYPES.has(typname)) return "number";
  if (typname === "bool") return "boolean";
  if (typname === "json" || typname === "jsonb") return "Json";
  if (STRING_TYPES.has(typname)) return "string";
  return "unknown";
}


const FN_STRING = new Set(["uuid", "text", "date", "timestamp with time zone", "timestamp without time zone", "character varying"]);
const FN_NUMBER = new Set(["integer", "smallint", "bigint", "numeric", "double precision", "real"]);

function tsFnType(pgType: string): string {
  if (pgType.endsWith("[]")) return `${tsFnType(pgType.slice(0, -2))}[]`;
  if (pgType === "void") return "undefined";
  if (FN_STRING.has(pgType)) return "string";
  if (FN_NUMBER.has(pgType)) return "number";
  if (pgType === "boolean") return "boolean";
  if (pgType === "jsonb" || pgType === "json") return "Json";
  throw new Error(`gen-db-types: unsupported RPC type "${pgType}". Keep RPCs to scalar/jsonb types or extend this script.`);
}

function tsType(c: ColRow): string {
  if (c.elem_typname) return `${tsScalar(c.elem_typname, c.elem_typtype ?? "b")}[]`;
  return tsScalar(c.typname, c.typtype);
}

async function main() {
  const db = new PGlite();
  await db.exec(fs.readFileSync(SHIM, "utf8"));
  for (const m of listMigrations()) await db.exec(m.sql);

  const cols = (
    await db.query<ColRow>(`
      select c.relname as table_name, a.attname as column_name, t.typname, t.typtype,
             et.typname as elem_typname, et.typtype as elem_typtype,
             a.attnotnull as not_null,
             (a.atthasdef or a.attidentity <> '' or a.attgenerated <> '') as has_default
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_type t on t.oid = a.atttypid
      left join pg_type et on et.oid = t.typelem and t.typcategory = 'A'
      where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
      order by c.relname, a.attnum`)
  ).rows;

  const enums = (
    await db.query<{ name: string; label: string }>(`
      select t.typname as name, e.enumlabel as label
      from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' order by t.typname, e.enumsortorder`)
  ).rows;

  const fks = (
    await db.query<{
      conname: string; table_name: string; cols: string[]; ref_schema: string; ref_table: string; ref_cols: string[]; one_to_one: boolean;
    }>(`
      select con.conname, c.relname as table_name,
             array(select a.attname from unnest(con.conkey) k join pg_attribute a on a.attrelid = con.conrelid and a.attnum = k order by array_position(con.conkey, k)) as cols,
             rn.nspname as ref_schema, rc.relname as ref_table,
             array(select a.attname from unnest(con.confkey) k join pg_attribute a on a.attrelid = con.confrelid and a.attnum = k order by array_position(con.confkey, k)) as ref_cols,
             exists (
               select 1 from pg_index i
               where i.indrelid = con.conrelid and (i.indisunique or i.indisprimary)
                 and i.indnatts = cardinality(con.conkey)
                 and (select array_agg(x order by x) from unnest(i.indkey::int2[]) x) = (select array_agg(x order by x) from unnest(con.conkey) x)
             ) as one_to_one
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_class rc on rc.oid = con.confrelid
      join pg_namespace rn on rn.oid = rc.relnamespace
      where con.contype = 'f' and n.nspname = 'public'
      order by c.relname, con.conname`)
  ).rows;

  const fns = (
    await db.query<{ name: string; arg_names: string[] | null; arg_types: string[] | null; n_defaults: number; ret: string; retset: boolean }>(`
      select p.proname as name, p.proargnames as arg_names,
             (select array_agg(format_type(t, null) order by ord) from unnest(p.proargtypes::oid[]) with ordinality as u(t, ord)) as arg_types,
             p.pronargdefaults as n_defaults, format_type(p.prorettype, null) as ret, p.proretset as retset
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f'
      order by p.proname`)
  ).rows;

  const tables = [...new Set(cols.map((c) => c.table_name))];
  const out: string[] = [];
  out.push("// Generated by scripts/gen-db-types.ts from supabase/migrations. DO NOT EDIT. Run `npm run db:types`.");
  out.push("");
  out.push("export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];");
  out.push("");
  out.push("export type Database = {");
  out.push("  public: {");
  out.push("    Tables: {");
  for (const t of tables) {
    const tc = cols.filter((c) => c.table_name === t);
    out.push(`      ${t}: {`);
    out.push("        Row: {");
    for (const c of tc) out.push(`          ${c.column_name}: ${tsType(c)}${c.not_null ? "" : " | null"};`);
    out.push("        };");
    out.push("        Insert: {");
    for (const c of tc) {
      const optional = c.has_default || !c.not_null;
      out.push(`          ${c.column_name}${optional ? "?" : ""}: ${tsType(c)}${c.not_null ? "" : " | null"};`);
    }
    out.push("        };");
    out.push("        Update: {");
    for (const c of tc) out.push(`          ${c.column_name}?: ${tsType(c)}${c.not_null ? "" : " | null"};`);
    out.push("        };");
    const rel = fks.filter((f) => f.table_name === t);
    if (rel.length === 0) {
      out.push("        Relationships: [];");
    } else {
      out.push("        Relationships: [");
      for (const f of rel) {
        out.push("          {");
        out.push(`            foreignKeyName: "${f.conname}";`);
        out.push(`            columns: [${f.cols.map((c) => `"${c}"`).join(", ")}];`);
        out.push(`            isOneToOne: ${f.one_to_one};`);
        out.push(`            referencedRelation: "${f.ref_table}";`);
        out.push(`            referencedColumns: [${f.ref_cols.map((c) => `"${c}"`).join(", ")}];`);
        out.push("          },");
      }
      out.push("        ];");
    }
    out.push("      };");
  }
  out.push("    };");
  out.push("    Views: { [_ in never]: never };");
  if (fns.length === 0) {
    out.push("    Functions: { [_ in never]: never };");
  } else {
    out.push("    Functions: {");
    for (const f of fns) {
      if (f.retset) throw new Error(`gen-db-types: set-returning function ${f.name} is not supported`);
      const types = f.arg_types ?? [];
      const names = f.arg_names ?? [];
      const firstOptional = types.length - f.n_defaults;
      out.push(`      ${f.name}: {`);
      if (types.length === 0) out.push("        Args: Record<PropertyKey, never>;");
      else {
        out.push("        Args: {");
        types.forEach((t, i) => out.push(`          ${names[i]}${i >= firstOptional ? "?" : ""}: ${tsFnType(t)};`));
        out.push("        };");
      }
      out.push(`        Returns: ${tsFnType(f.ret)};`);
      out.push("      };");
    }
    out.push("    };");
  }
  out.push("    Enums: {");
  const enumNames = [...new Set(enums.map((e) => e.name))];
  for (const name of enumNames) {
    out.push(`      ${name}: ${enums.filter((e) => e.name === name).map((e) => `"${e.label}"`).join(" | ")};`);
  }
  out.push("    };");
  out.push("    CompositeTypes: { [_ in never]: never };");
  out.push("  };");
  out.push("};");
  out.push("");
  out.push("export type Tables<T extends keyof Database[\"public\"][\"Tables\"]> = Database[\"public\"][\"Tables\"][T][\"Row\"];");
  out.push("export type TablesInsert<T extends keyof Database[\"public\"][\"Tables\"]> = Database[\"public\"][\"Tables\"][T][\"Insert\"];");
  out.push("export type TablesUpdate<T extends keyof Database[\"public\"][\"Tables\"]> = Database[\"public\"][\"Tables\"][T][\"Update\"];");
  out.push("export type Enums<T extends keyof Database[\"public\"][\"Enums\"]> = Database[\"public\"][\"Enums\"][T];");
  out.push("");
  out.push("/** Runtime copies of the enums, so Zod schemas derive from the database (single source of truth). */");
  out.push("export const Constants = {");
  out.push("  public: {");
  out.push("    Enums: {");
  for (const name of enumNames) {
    out.push(`      ${name}: [${enums.filter((e) => e.name === name).map((e) => `"${e.label}"`).join(", ")}],`);
  }
  out.push("    },");
  out.push("  },");
  out.push("} as const;");
  out.push("");

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, out.join("\n"));
  console.log(`Wrote ${path.relative(process.cwd(), OUT)} (${tables.length} tables, ${enumNames.length} enums)`);
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
