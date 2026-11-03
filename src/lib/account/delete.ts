import "server-only";
import { ATTACHMENT_BUCKET } from "@/lib/data/messages-constants";
import { REQUEST_MEDIA_BUCKET, SESSION_MEDIA_BUCKET } from "@/lib/media/rules";
import { PHOTO_BUCKET } from "@/lib/data/progress-constants";
import { log } from "@/lib/logger";
import { notify } from "@/lib/notifications/content";
import { createNotification } from "@/lib/notifications/service";
import { createAdminClient } from "@/lib/supabase/admin";

/** Buckets whose objects live under `<client id>/…`. A new private bucket for client files must be added here. */
export const CLIENT_BUCKETS = [PHOTO_BUCKET, ATTACHMENT_BUCKET, SESSION_MEDIA_BUCKET, REQUEST_MEDIA_BUCKET] as const;

const PAGE = 100;
const MAX_DEPTH = 4;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Listing {
  data: { name: string; id: string | null }[] | null;
  error: { message: string } | null;
}
interface BucketApi {
  list(path: string, options: { limit: number; offset: number }): PromiseLike<Listing>;
  remove(paths: string[]): PromiseLike<{ error: { message: string } | null }>;
}
/** The slice of Supabase Storage this needs, so it can be tested without a server. */
export interface FileStore {
  from(bucket: string): BucketApi;
}

/** Every object under `prefix`, however deep. Folders come back with a null id. */
async function listFiles(api: BucketApi, prefix: string, depth = 0): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await api.list(prefix, { limit: PAGE, offset });
    if (error) throw new Error(`list ${prefix}: ${error.message}`);
    if (!data?.length) break;
    for (const item of data) {
      const path = `${prefix}/${item.name}`;
      if (item.id !== null) out.push(path);
      else if (depth < MAX_DEPTH) out.push(...(await listFiles(api, path, depth + 1)));
    }
    if (data.length < PAGE) break;
  }
  return out;
}

/** Removes every file a client has in private storage, by listing their folder (not just the files the database knows of). */
export async function purgeClientFiles(store: FileStore, clientId: string): Promise<number> {
  // An empty or odd prefix would list the whole bucket. Refuse anything that isn't a plain id.
  if (!UUID.test(clientId)) throw new Error("purgeClientFiles: refusing a prefix that isn't a client id");
  let removed = 0;
  for (const bucket of CLIENT_BUCKETS) {
    const api = store.from(bucket);
    const paths = await listFiles(api, clientId);
    for (let i = 0; i < paths.length; i += PAGE) {
      const chunk = paths.slice(i, i + PAGE);
      const { error } = await api.remove(chunk);
      if (error) throw new Error(`remove from ${bucket}: ${error.message}`);
      removed += chunk.length;
    }
  }
  return removed;
}

/** Thrown when the data is gone but the login could not be closed; the caller must say so rather than claim success. */
export class LoginNotClosedError extends Error {
  constructor() {
    super("client data deleted but the auth user could not be removed");
    this.name = "LoginNotClosedError";
  }
}

/**
 * Permanently deletes a client and everything about them (D-106).
 *
 * The order matters. Files go first, so a storage failure stops everything and the client can simply try again.
 * Then the `clients` row, whose cascades remove every row of theirs. Only then the sign-in: deleting it first would
 * leave all their data behind, because `clients.profile_id` is ON DELETE SET NULL (a coach's record outlives a login).
 * Finally the coach is told, by first name only.
 */
export async function deleteClientAccount(input: { clientId: string; profileId: string; coachId: string; clientName: string }): Promise<void> {
  const admin = createAdminClient();

  const files = await purgeClientFiles(admin.storage, input.clientId);

  // Old notifications that point at this client would keep a first name on the coach's screen.
  await admin.from("notifications").delete().eq("recipient_id", input.coachId).like("link", `%${input.clientId}%`);

  const removed = await admin.from("clients").delete().eq("id", input.clientId);
  if (removed.error) throw removed.error;

  let closed = await admin.auth.admin.deleteUser(input.profileId);
  if (closed.error && closed.error.status !== 404) closed = await admin.auth.admin.deleteUser(input.profileId); // once more
  if (closed.error && closed.error.status !== 404) {
    log.error("account.delete_login_not_closed", { code: String(closed.error.status ?? closed.error.code ?? "unknown") });
    throw new LoginNotClosedError();
  }

  await createNotification(input.coachId, notify.clientLeft(input.clientName));
  log.info("account.deleted", { files });
}
