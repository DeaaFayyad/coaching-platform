import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createMockProvider } from "./mock";
import { createBucketStore, MOCK_BUCKET } from "./mock-store-supabase";

/** Just enough of Supabase Storage, in memory, to run the stand-in provider over it as the public demo does. */
function fakeStorage() {
  const files = new Map<string, Blob>();
  const notFound = { message: "Object not found" };
  const bucket = {
    upload: async (name: string, body: Blob) => (files.set(name, body), { data: {}, error: null }),
    download: async (name: string) => (files.has(name) ? { data: files.get(name)!, error: null } : { data: null, error: notFound }),
    exists: async (name: string) => ({ data: files.has(name), error: null }),
    list: async (folder: string) => ({
      data: [...files].filter(([n]) => n.startsWith(`${folder}/`)).map(([n, b]) => ({ name: n.slice(folder.length + 1), metadata: { size: b.size } })).sort((a, b) => a.name.localeCompare(b.name)),
      error: null,
    }),
    remove: async (names: string[]) => (names.forEach((n) => files.delete(n)), { data: [], error: null }),
    copy: async (from: string, to: string) => (files.set(to, files.get(from)!), { data: {}, error: null }),
    info: async (name: string) => (files.has(name) ? { data: { size: files.get(name)!.size }, error: null } : { data: null, error: notFound }),
    createSignedUrl: async (name: string, ttl: number, options?: { download?: string }) => ({ data: { signedUrl: `https://storage.test/${name}?ttl=${ttl}${options?.download ? `&download=${options.download}` : ""}` }, error: null }),
  };
  const client = { storage: { from: (name: string) => (expect(name).toBe(MOCK_BUCKET), bucket) } } as unknown as SupabaseClient;
  return { files, client };
}

describe("the stand-in video provider over a storage bucket", () => {
  it("takes pieces, joins them into one file, plays by a short-lived link and cleans up", async () => {
    const { files, client } = fakeStorage();
    let clock = 1_000_000;
    const p = createMockProvider({ store: createBucketStore(client, "test-only-server-key"), processingMs: 0, now: () => clock });
    const ticket = await p.createUpload({ videoId: "v1", media: "video", mimeType: "video/mp4", bytes: 10, durationHintS: 20, corsOrigin: "http://localhost:3000" });
    const bytes = new TextEncoder().encode("0123456789");
    const send = (start: number, end: number) => p.receiveChunk(ticket.uploadId, { start, end, total: 10 }, bytes.slice(start, end + 1));

    expect(await send(0, 3)).toMatchObject({ received: 4, complete: false });
    expect(await send(7, 9)).toMatchObject({ received: 4, complete: false }); // a gap: told where to go back to
    expect(await p.assetIdForUpload(ticket.uploadId)).toBeNull();
    const done = await send(4, 9);
    expect(done).toMatchObject({ received: 10, complete: true });
    const assetId = done.assetId!;
    clock += 1;

    expect(await files.get(`assets/${assetId}.bin`)!.text()).toBe("0123456789");
    expect([...files.keys()].filter((n) => n.includes(".parts/"))).toEqual([]);
    expect(await p.readMedia(assetId)).toMatchObject({ size: 10, url: `https://storage.test/assets/${assetId}.bin?ttl=300` });
    expect(await p.readMedia(assetId, "recording")).toMatchObject({ url: expect.stringContaining("download=recording") });

    const clip = await p.clipAsset(assetId, { startS: 1, endS: 5 });
    await p.deleteAsset(assetId);
    expect(await p.getAsset(assetId)).toBeNull();
    expect(await p.readMedia(assetId)).toBeNull();
    expect((await p.readMedia(clip.assetId))?.size).toBe(10);

    // An upload that is given up leaves no pieces behind.
    const second = await p.createUpload({ videoId: "v2", media: "video", mimeType: "video/mp4", bytes: 10, durationHintS: 5, corsOrigin: "http://localhost:3000" });
    await p.receiveChunk(second.uploadId, { start: 0, end: 3, total: 10 }, bytes.slice(0, 4));
    await p.cancelUpload(second.uploadId);
    expect([...files.keys()].filter((n) => n.includes(second.uploadId))).toEqual([]);
  });
});
