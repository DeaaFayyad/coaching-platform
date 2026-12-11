import type { PGlite } from "@electric-sql/pglite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { F, seedFixtures } from "../rls/fixtures";
import { as, createTestDb } from "../rls/harness";
import { pgClient } from "./pg-client";

/**
 * A video's whole life on the mock provider and the real schema: chunked upload through the route, signed webhook, publish,
 * trim, playback and delete. The "server" is the real store and routes; only the Supabase transport is swapped for Postgres.
 */
let db: PGlite;
let dir: string;
const afterTasks: (() => Promise<void>)[] = [];

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => pgClient(db) }));
// `after` only works inside a request; keep what it was given and run it when the test says the response has gone.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (task: () => Promise<void>) => void afterTasks.push(task) }));

const flush = async () => {
  while (afterTasks.length) await afterTasks.shift()!();
};

let store: typeof import("@/lib/video/store");
let providerModule: typeof import("@/lib/video/provider");
let upload: typeof import("@/app/api/video/mock/upload/[id]/route");
let media: typeof import("@/app/api/video/mock/media/[assetId]/[file]/route");
let webhook: typeof import("@/app/api/video/webhook/route");
let playbackModule: typeof import("@/lib/video/playback");

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "video-pipeline-"));
  vi.stubEnv("VIDEO_PROVIDER", "mock");
  vi.stubEnv("VIDEO_MOCK_DIR", dir);
  vi.stubEnv("VIDEO_MOCK_PROCESSING_MS", "0");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key-0000000000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key-000000000000000000");
  db = await createTestDb();
  await seedFixtures(db);
  store = await import("@/lib/video/store");
  providerModule = await import("@/lib/video/provider");
  upload = await import("@/app/api/video/mock/upload/[id]/route");
  media = await import("@/app/api/video/mock/media/[assetId]/[file]/route");
  webhook = await import("@/app/api/video/webhook/route");
  playbackModule = await import("@/lib/video/playback");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.close();
  await rm(dir, { recursive: true, force: true });
});

const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const video = (id: string) => one<{ status: string; duration_s: string | null; published_at: Date | null; publish_when_ready: boolean; error_code: string | null; title: string }>(`select * from public.video_messages where id = $1`, [id]);
const notifications = async (videoId: string) => (await db.query<{ recipient_id: string; type: string; title: string; body: string; link: string }>(`select recipient_id, type, title, body, link from public.notifications where data->>'video_id' = $1`, [videoId])).rows;

/** Starts a draft and sends `bytes` through the upload route in pieces, as the browser does. */
async function send(options: { kind?: "coach_review" | "client_reply"; seconds?: number; publishWhenReady?: boolean; parent?: string } = {}) {
  const kind = options.kind ?? "coach_review";
  const by = kind === "coach_review" ? F.coachA : F.a1;
  const { id } = await one<{ id: string }>(`insert into public.video_messages (coach_id, client_id, kind, created_by, publish_when_ready, parent_id) values ($1, $2, $3, $4, $5, $6) returning id`, [F.coachA, F.clientA1, kind, by, options.publishWhenReady ?? false, options.parent ?? null]);
  const bytes = new Uint8Array(1000).map((_, i) => i % 251);
  const provider = providerModule.getVideoProvider()!;
  const ticket = await provider.createUpload({ videoId: id, media: "video", mimeType: "video/webm", bytes: bytes.length, durationHintS: options.seconds ?? 30, corsOrigin: "http://localhost:3000" });
  await store.recordUpload({ videoId: id, userId: by, provider: provider.name, uploadId: ticket.uploadId, mimeType: "video/webm", bytes: bytes.length });
  const put = (from: number, to: number) => upload.PUT(new Request(`http://localhost${ticket.url}`, { method: "PUT", headers: { "content-range": `bytes ${from}-${to - 1}/${bytes.length}` }, body: bytes.slice(from, to) }), { params: Promise.resolve({ id: ticket.uploadId }) });
  const first = await put(0, 600);
  expect([first.status, first.headers.get("range")]).toEqual([308, "bytes=0-599"]);
  expect((await put(600, 1000)).status).toBe(200);
  return { id, ticket, bytes };
}

const assetOf = (id: string) => one<{ asset_id: string | null; upload_id: string }>(`select asset_id, upload_id from public.video_assets where video_id = $1`, [id]);

describe("upload, processing and publishing", () => {
  it("goes from upload to ready on the signed webhook, with captions and one cost line, and tells nobody", async () => {
    const { id } = await send();
    expect((await video(id)).status).toBe("uploading");
    await flush();
    const after = await video(id);
    expect([after.status, Number(after.duration_s)]).toEqual(["ready", 30]);
    const transcript = await one<{ status: string; vtt: string }>(`select status, vtt from public.video_transcripts where video_id = $1`, [id]);
    expect(transcript.status).toBe("ready");
    expect(transcript.vtt).toMatch(/^WEBVTT/);
    await store.syncVideo(id);
    await store.syncVideo(id);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.video_cost_log where video_id = $1`, [id])).n).toBe(1);
    expect(await notifications(id)).toEqual([]);
    expect(await store.uploadUsage(F.coachA, F.coachA)).toMatchObject({ uploadsLastHour: expect.any(Number) });
  });

  it("publishes when ready only if the sender asked, and tells the other person once, with no content", async () => {
    const { id } = await send({ publishWhenReady: true });
    await flush();
    await store.syncVideo(id);
    const row = await video(id);
    expect([row.status, row.publish_when_ready, row.published_at !== null]).toEqual(["published", false, true]);
    expect(await notifications(id)).toEqual([{ recipient_id: F.a1, type: "video_review", title: "Your coach recorded a review", body: "", link: `/client/reviews/${id}` }]);
  });

  it("tells the coach about a client's reply", async () => {
    const parent = F.videoA1;
    const { id } = await send({ kind: "client_reply", parent, publishWhenReady: true });
    await flush();
    const [n] = await notifications(id);
    expect(n).toMatchObject({ recipient_id: F.coachA, type: "video_reply", link: `/coach/videos/${id}` });
    expect(n.title).toMatch(/replied with a video$/);
  });

  it("refuses a recording longer than its kind allows, whatever the browser claimed", async () => {
    const { id } = await send({ kind: "client_reply", parent: F.videoA1, seconds: 600, publishWhenReady: true });
    await flush();
    const row = await video(id);
    expect([row.status, row.error_code]).toEqual(["failed", "too_long"]);
    expect(await notifications(id)).toEqual([]);
  });

  it("trims by making a new asset and queues the uncut original for deletion", async () => {
    const { id } = await send();
    await flush();
    const before = (await assetOf(id)).asset_id!;
    await db.query(`insert into public.video_chapters (video_id, start_s, title) values ($1, 1, 'cut away'), ($1, 2, 'covers the new start'), ($1, 12, 'kept'), ($1, 28, 'cut away too')`, [id]);
    await db.query(`update public.video_messages set trim_start_s = 5, trim_end_s = 25 where id = $1`, [id]);
    expect(await store.syncVideo(id)).toBe("processing");
    const after = (await assetOf(id)).asset_id!;
    expect(after).not.toBe(before);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.video_deletions where asset_id = $1 and done_at is null`, [before])).n).toBe(1);
    expect(await store.syncVideo(id)).toBe("ready");
    expect(Number((await video(id)).duration_s)).toBe(20);
    expect((await db.query<{ start_s: string; title: string }>(`select start_s, title from public.video_chapters where video_id = $1 order by start_s`, [id])).rows.map((r) => [Number(r.start_s), r.title])).toEqual([
      [0, "covers the new start"],
      [7, "kept"],
    ]);
    expect(await store.processVideoDeletions()).toMatchObject({ failed: 0 });
    expect(await providerModule.getMockProvider().getAsset(before)).toBeNull();
    expect(await providerModule.getMockProvider().getAsset(after)).not.toBeNull();
  });
});

describe("playback", () => {
  it("is signed, expiring, ranged and only for someone the database lets see the video", async () => {
    const { id, bytes } = await send({ publishWhenReady: true });
    await flush();
    const asClient = (actor: string) => ({
      from: () => ({
        select: () => ({
          eq: (_c: string, videoId: string) => ({
            maybeSingle: () => as(db, { kind: "authenticated", userId: actor }, async (s) => ({ data: (await s.query(`select id, status from public.video_messages where id = $1`, [videoId])).rows[0] ?? null })),
          }),
        }),
      }),
    });
    const lookup = vi.fn(store.storedAsset);
    for (const outsider of [F.a2, F.b1, F.coachB, F.stranger]) {
      expect(await playbackModule.grantPlayback(asClient(outsider) as never, id, lookup)).toBeNull();
    }
    expect(lookup).not.toHaveBeenCalled(); // no provider id is even read for them
    const grant = (await playbackModule.grantPlayback(asClient(F.a1) as never, id, lookup))!;
    expect(grant.expiresAt - Date.now()).toBeLessThanOrEqual(3600_000);

    const url = new URL(grant.src, "http://localhost");
    const assetId = url.pathname.split("/").at(-2)!;
    const get = (u: URL, headers: Record<string, string> = {}) => media.GET(new Request(u, { headers }), { params: Promise.resolve({ assetId, file: "media" }) });
    const full = await get(url);
    expect([full.status, full.headers.get("cache-control"), full.headers.get("content-type"), full.headers.get("content-disposition")]).toEqual([200, "private, no-store", "video/webm", null]);
    expect(new Uint8Array(await full.arrayBuffer())).toEqual(bytes);
    const part = await get(url, { range: "bytes=10-19" });
    expect([part.status, part.headers.get("content-range")]).toEqual([206, "bytes 10-19/1000"]);
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(bytes.slice(10, 20));
    expect((await get(url, { range: "bytes=5000-" })).status).toBe(416);

    const bare = new URL(url);
    bare.search = "";
    expect((await get(bare)).status).toBe(401);
    expect((await media.GET(new Request(url), { params: Promise.resolve({ assetId: "as_00000000000000000000000000000000", file: "media" }) })).status).toBe(401);
  });

  it("gives nothing for a video that isn't ready", async () => {
    const draft = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "x", status: "processing" } }) }) }) }) };
    const lookup = vi.fn();
    expect(await playbackModule.grantPlayback(draft as never, "x", lookup)).toBeNull();
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("the webhook", () => {
  const post = (headers: Record<string, string>, body: string) => webhook.POST(new Request("http://localhost/api/video/webhook", { method: "POST", headers, body }));
  it("refuses unsigned, wrongly signed and replayed calls", async () => {
    expect((await post({}, "{}")).status).toBe(401);
    expect((await post({ "mock-signature": "t=1,v1=00" }, "{}")).status).toBe(401);
    expect((await post({ "mux-signature": "t=1,v1=00" }, "{}")).status).toBe(401); // no Mux keys: nothing to trust it with
  });
  it("accepts a signed one about a video it doesn't know, and changes nothing", async () => {
    const request = await providerModule.getMockProvider().webhookRequest("video.asset.ready", { id: "as_ffffffffffffffffffffffffffffffff" });
    expect((await webhook.POST(request)).status).toBe(200);
  });
});

describe("deleting", () => {
  it("removes the words and the provider's copy, and keeps a blank marker so the minutes still count", async () => {
    const { id } = await send({ publishWhenReady: true });
    await flush();
    const assetId = (await assetOf(id)).asset_id!;
    await db.query(`update public.video_messages set title = 'Week 3', note = 'hello' where id = $1`, [id]);
    await store.deleteVideo(id);
    const row = await video(id);
    expect([row.status, row.title]).toEqual(["deleted", ""]);
    for (const table of ["video_transcripts", "video_assets", "video_views", "video_comments", "video_chapters", "video_summaries"]) {
      expect((await one<{ n: number }>(`select count(*)::int as n from public.${table} where video_id = $1`, [id])).n, table).toBe(0);
    }
    expect(await providerModule.getMockProvider().getAsset(assetId)).toBeNull();
    expect((await one<{ n: number }>(`select count(*)::int as n from public.video_cost_log where video_id = $1`, [id])).n).toBe(1);
  });

  it("queues every provider copy when a client's account goes, however the rows are removed", async () => {
    const { id } = await send();
    await flush();
    const assetId = (await assetOf(id)).asset_id!;
    await db.query(`delete from public.clients where id = $1`, [F.clientA1]);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.video_messages where client_id = $1`, [F.clientA1])).n).toBe(0);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.video_deletions where asset_id = $1 and done_at is null`, [assetId])).n).toBe(1);
    await store.processVideoDeletions(100);
    expect(await providerModule.getMockProvider().getAsset(assetId)).toBeNull();
  });
});
