import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/db/types";

type Admin = SupabaseClient<Database>;
type Table = keyof Database["public"]["Tables"];

/**
 * Bulk insert in chunks.
 *
 * `defaultToNull: false` matters. By default the Supabase client sends every row with the UNION of all the rows'
 * keys, and a key one row lacks becomes NULL. A column that is `not null default false` (say `flagged`, which only a
 * couple of rows set) then rejects the whole chunk, so a seed built from uneven rows stops half way. With
 * `missing=default` an absent key takes the column's default, which is what the in-process tests always assumed.
 */
export async function bulkInsert(
  admin: Admin,
  table: Table,
  rows: object[],
  size = 400,
): Promise<void> {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await admin
      .from(table)
      .insert(rows.slice(i, i + size) as never, { defaultToNull: false });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

/** Deletes rows (by a column's value) and fails loudly, naming the table. */
export async function wipeWhere(
  admin: Admin,
  table: Table,
  column: string,
  values: string[],
): Promise<void> {
  if (values.length === 0) return;
  const { error } = await admin
    .from(table)
    .delete()
    .in(column as never, values);
  if (error) throw new Error(`clearing ${table}: ${error.message}`);
}
