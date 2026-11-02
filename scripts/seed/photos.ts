/**
 * Demo progress photos. They are synthetic placeholder silhouettes drawn here (no real people, no downloads), so the
 * photo timeline and the then-vs-now views have something to show. A later photo is drawn a little leaner or broader
 * to match the client's weight story, so a comparison visibly differs.
 */
import { deflateSync } from "node:zlib";
import { PHOTO_BUCKET } from "../../src/lib/data/progress-constants";
import { addDays, type YMD } from "../../src/lib/format/au";
import { bulkInsert, wipeWhere } from "./db";
import type { IdentityResult } from "./identity";
import type { SeedContext } from "./types";

type Pose = "front" | "side" | "back";

export interface PhotoPlanItem {
  slug: string;
  clientId: string;
  takenOn: YMD;
  pose: Pose;
  /** Storage path inside the bucket; always starts with the client's id. */
  path: string;
  /** Relative body width: 1 is the first photo, below 1 is leaner. */
  build: number;
}

/** Who has photos and when (days before today). Only clients with a story that includes photos. */
const PLAN: Record<
  string,
  { days: number[]; poses: Pose[]; buildAtEnd: number }
> = {
  mia: { days: [41, 20, 4], poses: ["front", "side"], buildAtEnd: 0.93 },
  liam: { days: [41, 4], poses: ["front"], buildAtEnd: 1.06 },
  ben: { days: [35, 6], poses: ["front", "side"], buildAtEnd: 0.99 },
  chloe: { days: [9], poses: ["front"], buildAtEnd: 1 },
  olivia: { days: [41], poses: ["front"], buildAtEnd: 1 },
};

/** Pure: which photos to create. Unit-tested. */
export function buildPhotoPlan(input: {
  today: YMD;
  clients: IdentityResult["clients"];
}): PhotoPlanItem[] {
  const out: PhotoPlanItem[] = [];
  for (const [slug, plan] of Object.entries(PLAN)) {
    const info = input.clients[slug];
    if (!info) continue;
    plan.days.forEach((daysAgo, i) => {
      const takenOn = addDays(input.today, -daysAgo);
      if (takenOn < info.startDate) return;
      const t = plan.days.length === 1 ? 0 : i / (plan.days.length - 1);
      const build = 1 + (plan.buildAtEnd - 1) * t;
      for (const pose of plan.poses)
        out.push({
          slug,
          clientId: info.clientId,
          takenOn,
          pose,
          path: `${info.clientId}/seed-${takenOn}-${pose}.png`,
          build,
        });
    });
  }
  return out;
}

// --- a tiny PNG writer ------------------------------------------------------------------------------------------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

export function renderSilhouette(
  { pose, build, hue }: { pose: Pose; build: number; hue: number },
  width = 240,
  height = 320,
): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const cx = width / 2;
  const sideScale = pose === "side" ? 0.55 : 1;
  const shoulder = width * 0.22 * build * sideScale;
  const waist = width * 0.15 * build * sideScale;
  const leg = width * 0.075 * build * sideScale;
  const [r0, g0, b0] = hslToRgb(hue, 0.28, 0.82);
  const [r1, g1, b1] = hslToRgb(hue, 0.3, 0.62);
  const fig = pose === "back" ? [58, 66, 78] : [48, 58, 70];
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    const k = y / height;
    for (let x = 0; x < width; x++) {
      let [r, g, b] = [
        r0 + (r1 - r0) * k,
        g0 + (g1 - g0) * k,
        b0 + (b1 - b0) * k,
      ];
      const dx = Math.abs(x - cx);
      const head =
        (x - cx) ** 2 + (y - height * 0.14) ** 2 <= (height * 0.065) ** 2;
      const neck = y > height * 0.19 && y < height * 0.24 && dx < width * 0.045;
      const torsoT = (y - height * 0.24) / (height * 0.34);
      const torso =
        torsoT >= 0 &&
        torsoT <= 1 &&
        dx < shoulder + (waist - shoulder) * torsoT;
      const legs =
        y > height * 0.57 &&
        y < height * 0.95 &&
        dx > (pose === "side" ? 0 : width * 0.012) &&
        dx < leg * 2 + (pose === "side" ? 0 : width * 0.012);
      if (head || neck || torso || legs) [r, g, b] = fig;
      const p = row + 1 + x * 3;
      raw[p] = Math.round(r);
      raw[p + 1] = Math.round(g);
      raw[p + 2] = Math.round(b);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

export async function seedPhotos(
  ctx: SeedContext,
  identity: IdentityResult,
  today: YMD,
): Promise<void> {
  const { admin } = ctx;
  const plan = buildPhotoPlan({ today, clients: identity.clients });
  const clientIds = Object.values(identity.clients).map((c) => c.clientId);

  // Regenerate from scratch: remove the earlier demo photos (rows and files), then write the plan.
  const { data: old, error: oldError } = await admin
    .from("progress_photos")
    .select("storage_path")
    .in("client_id", clientIds);
  if (oldError) throw new Error(`reading progress_photos: ${oldError.message}`);
  const oldPaths = (old ?? [])
    .map((p) => p.storage_path)
    .filter((p) => p.split("/")[1]?.startsWith("seed-"));
  if (oldPaths.length > 0)
    await admin.storage.from(PHOTO_BUCKET).remove(oldPaths);
  await wipeWhere(admin, "progress_photos", "client_id", clientIds);

  for (const [i, p] of plan.entries()) {
    const png = renderSilhouette({
      pose: p.pose,
      build: p.build,
      hue: (i * 47) % 360,
    });
    const { error } = await admin.storage
      .from(PHOTO_BUCKET)
      .upload(p.path, png, { contentType: "image/png", upsert: true });
    if (error) throw new Error(`uploading ${p.path}: ${error.message}`);
  }
  await bulkInsert(
    admin,
    "progress_photos",
    plan.map((p) => ({
      client_id: p.clientId,
      taken_on: p.takenOn,
      pose: p.pose,
      storage_path: p.path,
    })),
  );
  console.log(`    ${plan.length} placeholder progress photos`);
}
