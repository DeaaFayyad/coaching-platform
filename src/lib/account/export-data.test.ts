import { describe, expect, it } from "vitest";
import { readZip } from "@/test/zip-reader";
import { buildClientExport, MAX_IMAGE_BYTES } from "./export";

type Row = Record<string, unknown>;

/**
 * A recording stand-in for the Supabase client. It records how every query was scoped (by client_id, or by parent
 * ids), so the test can assert the export never asks for rows that aren't the client's. Row-level security is the
 * real wall (tests/rls); this checks the export doesn't lean on it.
 */
function fakeDb(data: Record<string, Row[]>, files: Record<string, Uint8Array> = {}) {
  const queries: { table: string; filter: string }[] = [];
  const db = {
    from(table: string) {
      let filter = "";
      let rows: Row[] = data[table] ?? [];
      const q = {
        select: () => q,
        limit: () => q,
        eq(col: string, val: unknown) {
          filter = `${col}=${String(val)}`;
          rows = rows.filter((r) => r[col] === val);
          return q;
        },
        in(col: string, vals: unknown[]) {
          filter = `${col} in ${vals.length}`;
          rows = rows.filter((r) => vals.includes(r[col]));
          return q;
        },
        maybeSingle() {
          queries.push({ table, filter });
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        },
        then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
          queries.push({ table, filter });
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
      };
      return q;
    },
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          const f = files[`${bucket}/${path}`];
          return f ? { data: new Blob([f as BlobPart]), error: null } : { data: null, error: { message: "not found" } };
        },
      }),
    },
  };
  return { db: db as never, queries };
}

const NOW = new Date("2026-11-02T01:00:00Z");
const ME = { id: "c-1", fullName: "Jo Citizen" };

const data = (): Record<string, Row[]> => ({
  profiles: [{ id: "u-1", full_name: "Jo Citizen", email: "jo@example.com", timezone: "Australia/Sydney" }],
  clients: [{ id: "c-1", full_name: "Jo Citizen", email: "jo@example.com", goal_text: "Run 10 km" }],
  body_metrics: [
    { id: "b1", client_id: "c-1", weight_kg: 71.2 },
    { id: "b2", client_id: "c-2", weight_kg: 99 },
  ],
  daily_logs: [{ id: "d1", client_id: "c-1", note: '=HYPERLINK("http://evil")' }],
  exercise_favourites: [
    { profile_id: "u-1", exercise_id: "e-squat" },
    { profile_id: "u-2", exercise_id: "e-secret" },
  ],
  progress_photos: [{ id: "11111111-aaaa", client_id: "c-1", storage_path: "c-1/front.jpg", taken_on: "2026-10-01", pose: "front" }],
  messages: [
    { id: "22222222-bbbb", client_id: "c-1", body: "hi", attachment_path: "c-1/m.jpg", created_at: "2026-10-02T00:00:00Z" },
    { id: "m2", client_id: "c-1", body: "no photo", attachment_path: null, created_at: "2026-10-03T00:00:00Z" },
  ],
  programs: [
    { id: "p1", client_id: "c-1", name: "Strength" },
    { id: "p2", client_id: "c-2", name: "Someone else" },
  ],
  program_weeks: [
    { id: "w1", program_id: "p1" },
    { id: "w2", program_id: "p2" },
  ],
  meal_plans: [],
  quick_logs: [
    { id: "q1", client_id: "c-1", log_date: "2026-10-30", note: "Shared with my coach", visibility: "coach" },
    { id: "q2", client_id: "c-1", log_date: "2026-10-31", note: "PRIVATE thoughts", visibility: "private" },
    { id: "q3", client_id: "c-2", log_date: "2026-10-31", note: "Someone else's log", visibility: "coach" },
  ],
  journal_entries: [{ id: "j1", client_id: "c-1", body: "Just for me entry", visibility: "private" }],
});

const photos = { "progress-photos/c-1/front.jpg": new Uint8Array([1, 2, 3]), "message-attachments/c-1/m.jpg": new Uint8Array([4, 5]) };
const text = (zip: ReturnType<typeof readZip>, name: string) => new TextDecoder().decode(zip.find((f) => f.name === name)!.data);

describe("buildClientExport", () => {
  it("contains the client's data, their photos and a README, and every file passes the CRC check", async () => {
    const { db } = fakeDb(data(), photos);
    const out = await buildClientExport(db, ME, "u-1", NOW);
    const zip = readZip(out.zip);
    expect(zip.map((f) => f.name)).toEqual(
      expect.arrayContaining(["README.txt", "data.json", "csv/profile.csv", "csv/client.csv", "csv/body_metrics.csv", "csv/messages.csv", "photos/2026-10-01-front-11111111.jpg", "message-photos/2026-10-02-22222222.jpg"]),
    );
    expect(zip.every((f) => f.crcOk)).toBe(true);
    expect(out.filename).toBe("jo-citizen-data-2026-11-02.zip");
    expect(out.counts.body_metrics).toBe(1);
    expect(Array.from(zip.find((f) => f.name.startsWith("photos/"))!.data)).toEqual([1, 2, 3]);
  });

  it("never asks for another client's rows: every query is scoped to this client or to this client's own programs and plans", async () => {
    const { db, queries } = fakeDb(data(), photos);
    const out = await buildClientExport(db, ME, "u-1", NOW);
    const json = JSON.parse(text(readZip(out.zip), "data.json"));
    expect(JSON.stringify(json)).not.toContain("Someone else");
    expect(json.tables.body_metrics.map((r: Row) => r.id)).toEqual(["b1"]);
    expect(json.tables.programs.map((r: Row) => r.id)).toEqual(["p1"]);
    expect(json.tables.program_weeks.map((r: Row) => r.id)).toEqual(["w1"]);
    const unscoped = queries.filter((q) => !["client_id=c-1", "id=c-1", "id=u-1", "profile_id=u-1"].includes(q.filter) && !/^(program_id|plan_id|media_id|video_id) in \d+$/.test(q.filter));
    expect(unscoped).toEqual([]);
    // child tables are only asked about when there is a parent to ask about
    expect(queries.filter((q) => q.table === "meal_plan_days")).toEqual([]);
  });

  it("includes their videos with transcripts and short-lived download links, and nobody else's", async () => {
    const withVideo = data();
    withVideo.video_messages = [
      { id: "v-1", client_id: "c-1", kind: "coach_review", status: "published", title: "Week 6", created_at: "2026-10-30T00:00:00Z" },
      { id: "v-2", client_id: "c-2", kind: "coach_review", status: "published", title: "Not theirs", created_at: "2026-10-30T00:00:00Z" },
    ];
    withVideo.video_transcripts = [
      { video_id: "v-1", text: "Nice squats" },
      { video_id: "v-2", text: "Someone else's words" },
    ];
    const { db } = fakeDb(withVideo, photos);
    const out = await buildClientExport(db, ME, "u-1", NOW, async (id) => ({ url: `https://video.example/${id}?token=x`, expiresAt: NOW.getTime() + 3600_000 }));
    const zip = readZip(out.zip);
    expect(text(zip, "data.json")).toContain("Nice squats");
    expect(text(zip, "data.json")).not.toContain("Someone else");
    expect(text(zip, "video-links.txt")).toBe("2026-10-30 Week 6\r\n  https://video.example/v-1?token=x\r\n  Works until 2026-11-02T02:00:00.000Z");
  });

  it("includes their workout photos and videos, with the comments on them, and nobody else's", async () => {
    const withMedia = data();
    withMedia.session_media = [
      { id: "mm-1111111111", client_id: "c-1", session_id: "s1", storage_path: "c-1/s1/mm.mp4", status: "uploaded", created_at: "2026-10-04T00:00:00Z" },
      { id: "mm-2222222222", client_id: "c-2", session_id: "s2", storage_path: "c-2/s2/other.mp4", status: "uploaded", created_at: "2026-10-04T00:00:00Z" },
    ];
    withMedia.session_media_comments = [
      { id: "cm-1", media_id: "mm-1111111111", body: "Great depth" },
      { id: "cm-2", media_id: "mm-2222222222", body: "Someone else's comment" },
    ];
    const { db, queries } = fakeDb(withMedia, { ...photos, "session-media/c-1/s1/mm.mp4": new Uint8Array([9, 9]) });
    const out = await buildClientExport(db, ME, "u-1", NOW);
    const zip = readZip(out.zip);
    const json = JSON.parse(text(zip, "data.json"));
    expect(json.tables.session_media.map((r: Row) => r.id)).toEqual(["mm-1111111111"]);
    expect(json.tables.session_media_comments.map((r: Row) => r.id)).toEqual(["cm-1"]);
    expect(JSON.stringify(json)).not.toContain("Someone else's comment");
    expect(zip.some((f) => f.name.startsWith("workout-media/2026-10-04-mm-11111"))).toBe(true);
    expect(queries.filter((q) => q.table === "session_media_comments").every((q) => q.filter === "media_id in 1")).toBe(true);
  });

  it("includes the requests their coach sent, their answers (with the files) and their reminder choices, and nobody else's", async () => {
    const withRequests = data();
    withRequests.coach_requests = [
      { id: "rq-1", client_id: "c-1", title: "Squat form video" },
      { id: "rq-2", client_id: "c-2", title: "Someone else's request" },
    ];
    withRequests.request_submissions = [
      { id: "rs-1111111111", request_id: "rq-1", client_id: "c-1", storage_path: "c-1/rq-1/rs.mp4", status: "uploaded", created_at: "2026-10-05T00:00:00Z" },
      { id: "rs-2222222222", request_id: "rq-2", client_id: "c-2", storage_path: "c-2/rq-2/other.mp4", status: "uploaded", created_at: "2026-10-05T00:00:00Z" },
    ];
    withRequests.request_events = [
      { id: "ev-1", request_id: "rq-1", client_id: "c-1", kind: "cant", reason: "no_space" },
      { id: "ev-2", request_id: "rq-2", client_id: "c-2", kind: "shown" },
    ];
    const { db } = fakeDb(withRequests, { ...photos, "request-media/c-1/rq-1/rs.mp4": new Uint8Array([7, 7]) });
    const out = await buildClientExport(db, ME, "u-1", NOW);
    const zip = readZip(out.zip);
    const json = JSON.parse(text(zip, "data.json"));
    expect(json.tables.coach_requests.map((r: Row) => r.id)).toEqual(["rq-1"]);
    expect(json.tables.request_submissions.map((r: Row) => r.id)).toEqual(["rs-1111111111"]);
    expect(json.tables.request_events.map((r: Row) => r.id)).toEqual(["ev-1"]);
    expect(JSON.stringify(json)).not.toContain("Someone else");
    expect(zip.some((f) => f.name.startsWith("request-media/2026-10-05-rs-11111"))).toBe(true);
  });

  it("includes the reactions and comments on their workouts, their video notes and their readiness taps, and nobody else's", async () => {
    const d = data();
    d.session_reactions = [{ id: "re-1", client_id: "c-1", reaction: "fire" }, { id: "re-2", client_id: "c-2", reaction: "clap" }];
    d.session_comments = [{ id: "sc-1", client_id: "c-1", body: "Strong session" }, { id: "sc-2", client_id: "c-2", body: "Someone else's comment" }];
    d.request_submission_notes = [{ id: "rn-1", client_id: "c-1", at_seconds: 8.5, body: "Hips rise first" }];
    d.readiness_checks = [{ id: "rd-1", client_id: "c-1", sleep: 2, soreness: 1, energy: 3 }, { id: "rd-2", client_id: "c-2", sleep: 1, soreness: 1, energy: 1 }];
    const { db } = fakeDb(d, photos);
    const json = JSON.parse(text(readZip((await buildClientExport(db, ME, "u-1", NOW)).zip), "data.json"));
    expect(json.tables.session_reactions.map((r: Row) => r.id)).toEqual(["re-1"]);
    expect(json.tables.session_comments.map((r: Row) => r.id)).toEqual(["sc-1"]);
    expect(json.tables.request_submission_notes.map((r: Row) => r.id)).toEqual(["rn-1"]);
    expect(json.tables.readiness_checks.map((r: Row) => r.id)).toEqual(["rd-1"]);
    expect(JSON.stringify(json)).not.toContain("Someone else");
  });

  it("includes the exercises they starred, and nobody else's stars", async () => {
    const { db } = fakeDb(data(), photos);
    const json = JSON.parse(text(readZip((await buildClientExport(db, ME, "u-1", NOW)).zip), "data.json"));
    expect(json.tables.exercise_favourites.map((r: Row) => r.exercise_id)).toEqual(["e-squat"]);
    expect(JSON.stringify(json)).not.toContain("e-secret");
  });

  it("includes everything the client wrote in the honest check-in tables, private notes too, and nobody else's", async () => {
    const { db } = fakeDb(data(), photos);
    const zip = readZip((await buildClientExport(db, ME, "u-1", NOW)).zip);
    const json = JSON.parse(text(zip, "data.json"));
    expect(json.tables.quick_logs.map((r: Row) => r.id)).toEqual(["q1", "q2"]);
    expect(json.tables.journal_entries.map((r: Row) => r.body)).toEqual(["Just for me entry"]);
    expect(JSON.stringify(json)).not.toContain("Someone else's log");
    expect(zip.map((f) => f.name)).toEqual(expect.arrayContaining(["csv/quick_logs.csv", "csv/journal_entries.csv"]));
    expect(text(zip, "README.txt")).toContain("Just for me");
  });

  it("neutralises spreadsheet formulas in the CSVs but leaves data.json exact", async () => {
    const { db } = fakeDb(data(), photos);
    const zip = readZip((await buildClientExport(db, ME, "u-1", NOW)).zip);
    expect(text(zip, "csv/daily_logs.csv")).toContain("'=HYPERLINK");
    expect(JSON.parse(text(zip, "data.json")).tables.daily_logs[0].note).toBe('=HYPERLINK("http://evil")');
  });

  it("says plainly what it leaves out (the coach's private records)", async () => {
    const { db } = fakeDb(data(), photos);
    const zip = readZip((await buildClientExport(db, ME, "u-1", NOW)).zip);
    expect(text(zip, "README.txt")).toMatch(/private notes/i);
  });

  it("keeps going when a photo can't be fetched, and lists it in the README", async () => {
    const { db } = fakeDb(data(), { "message-attachments/c-1/m.jpg": new Uint8Array([4]) });
    const zip = readZip((await buildClientExport(db, ME, "u-1", NOW)).zip);
    expect(zip.some((f) => f.name.startsWith("photos/"))).toBe(false);
    expect(text(zip, "README.txt")).toContain("photos/2026-10-01-front-11111111.jpg");
  });

  it("stops adding photos at the size cap and tells the client which were left out", async () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES - 1);
    const { db } = fakeDb(data(), { "progress-photos/c-1/front.jpg": big, "message-attachments/c-1/m.jpg": new Uint8Array([4, 5]) });
    const zip = readZip((await buildClientExport(db, ME, "u-1", NOW)).zip);
    expect(zip.filter((f) => /^(photos|message-photos)\//.test(f.name)).map((f) => f.name)).toEqual(["photos/2026-10-01-front-11111111.jpg"]);
    expect(text(zip, "README.txt")).toContain("message-photos/2026-10-02-22222222.jpg");
  });

  it("fails loudly (rather than handing over a partial export) if a table can't be read", async () => {
    const { db } = fakeDb(data(), photos);
    const real = db as unknown as { from: (t: string) => unknown };
    const failing = { select: () => ({ eq: () => ({ limit: () => Promise.resolve({ data: null, error: { message: "boom" } }) }) }) };
    const broken = { ...real, from: (t: string) => (t === "habits" ? failing : real.from(t)), storage: (real as unknown as { storage: unknown }).storage };
    await expect(buildClientExport(broken as never, ME, "u-1", NOW)).rejects.toThrow(/export habits: boom/);
  });
});
