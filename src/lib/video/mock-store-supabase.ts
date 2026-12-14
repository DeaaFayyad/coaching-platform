import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MockStore } from "./mock-store";
import { VideoProviderError } from "./types";

/**
 * The stand-in video provider's files in a private storage bucket, for the public demo (hosts such as Vercel keep nothing
 * on disk). The bucket has no access policies, so only the server key reaches it; `npm run demo:reset` makes it and empties
 * it. A file arriving in pieces is kept as one object per piece until the last one is in.
 */
export const MOCK_BUCKET = "video-mock";

const PIECES = ".parts";
const at = (position: number) => String(position).padStart(12, "0");

export function createBucketStore(client: SupabaseClient, serverKey: string): MockStore {
  const bucket = () => client.storage.from(MOCK_BUCKET);
  const failed = () => new VideoProviderError("mock_storage", 502);

  async function put(name: string, data: string | Uint8Array | Blob, contentType: string) {
    const body = data instanceof Blob ? data : new Blob([data as BlobPart], { type: contentType });
    const { error } = await bucket().upload(name, body, { upsert: true, contentType });
    if (error) throw failed();
  }

  async function pieces(name: string): Promise<{ position: number; size: number; path: string }[]> {
    const { data, error } = await bucket().list(`${name}${PIECES}`, { limit: 1000, sortBy: { column: "name", order: "asc" } });
    if (error) throw failed();
    return (data ?? []).map((o) => ({ position: Number(o.name), size: Number(o.metadata?.size ?? 0), path: `${name}${PIECES}/${o.name}` }));
  }

  /** How far the pieces reach without a hole. */
  const reach = (list: { position: number; size: number }[]) => list.reduce((end, p) => (p.position <= end ? Math.max(end, p.position + p.size) : end), 0);

  return {
    async secret() {
      return createHmac("sha256", serverKey).update("stand-in-video-links").digest("hex");
    },
    async read(name) {
      const { data, error } = await bucket().download(name);
      if (!error) return data.text();
      // Not there is an ordinary answer; anything else (the storage service being down) is not.
      if ((await bucket().exists(name)).data === false) return null;
      throw failed();
    },
    write: put,
    partSize: async (name) => reach(await pieces(name)),
    writePart: (name, position, data) => put(`${name}${PIECES}/${at(position)}`, data, "application/octet-stream"),
    async finishPart(part, name, contentType) {
      const list = await pieces(part);
      const whole = new Uint8Array(reach(list));
      for (const piece of list) {
        const { data, error } = await bucket().download(piece.path);
        if (error) throw failed();
        whole.set(new Uint8Array(await data.arrayBuffer()), piece.position);
      }
      await put(name, whole, contentType);
      const { error } = await bucket().remove(list.map((p) => p.path));
      if (error) throw failed();
    },
    async copy(from, to) {
      const { error } = await bucket().copy(from, to);
      if (error) throw failed();
    },
    async remove(...names) {
      const left = (await Promise.all(names.map(pieces))).flat().map((p) => p.path);
      const { error } = await bucket().remove([...names, ...left]);
      if (error) throw failed();
    },
    async locate(name, downloadAs) {
      const { data: info, error } = await bucket().info(name);
      if (error || !info) return null;
      const signed = await bucket().createSignedUrl(name, 300, downloadAs ? { download: downloadAs } : undefined);
      if (signed.error) throw failed();
      return { size: Number(info.size ?? 0), url: signed.data.signedUrl };
    },
  };
}
