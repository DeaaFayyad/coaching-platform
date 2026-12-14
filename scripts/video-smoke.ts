/**
 * `npm run video:smoke`: one real round trip with Mux through the app's own adapter. It uploads the drawn sample clip as a
 * free test asset, waits for it, plays it with a signed address, checks that the unsigned address is refused, and deletes
 * it. Sends nothing without the Mux settings, and never prints keys, IDs or signed addresses.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createMuxProvider } from "../src/lib/video/mux";
import { VideoProviderError } from "../src/lib/video/types";

const NEEDED = ["MUX_TOKEN_ID", "MUX_TOKEN_SECRET", "MUX_SIGNING_KEY_ID", "MUX_SIGNING_PRIVATE_KEY"] as const;
const ORIGIN = "http://localhost:3000";

const step = (text: string) => console.log(`  ok  ${text}`);

async function until<T>(what: string, seconds: number, ask: () => Promise<T | null>): Promise<T> {
  const end = Date.now() + seconds * 1000;
  for (;;) {
    const answer = await ask();
    if (answer !== null) return answer;
    if (Date.now() > end) throw new Error(`${what} did not happen within ${seconds} seconds`);
    await new Promise((done) => setTimeout(done, 3000));
  }
}

/** The adapter's own requests, with the upload marked as a test so Mux does not charge for it. */
const asTest: typeof fetch = (input, init) => {
  if (String(input).endsWith("/video/v1/uploads") && init?.method === "POST") return fetch(input, { ...init, body: JSON.stringify({ ...JSON.parse(String(init.body)), test: true }) });
  return fetch(input, init);
};

async function main() {
  const missing = NEEDED.filter((name) => !process.env[name]);
  if (missing.length) {
    console.log(`SKIPPED: not set: ${missing.join(", ")}. Nothing was sent.`);
    console.log("NOT VERIFIED: uploads, processing, signed playback or deletion with the real video provider.");
    return;
  }
  const mux = createMuxProvider({
    tokenId: process.env.MUX_TOKEN_ID!,
    tokenSecret: process.env.MUX_TOKEN_SECRET!,
    signingKeyId: process.env.MUX_SIGNING_KEY_ID,
    signingPrivateKey: process.env.MUX_SIGNING_PRIVATE_KEY,
    restrictionId: process.env.MUX_PLAYBACK_RESTRICTION_ID || undefined,
    fetch: asTest,
  });
  const clip = await readFile(fileURLToPath(new URL("./demo/sample-review.mp4", import.meta.url)));

  const upload = await mux.createUpload({ videoId: "smoke-test", media: "video", mimeType: "video/mp4", bytes: clip.length, durationHintS: 40, corsOrigin: ORIGIN });
  let assetId: string | null = null;
  try {
    const sent = await fetch(upload.url, { method: "PUT", headers: { "content-type": "video/mp4", origin: ORIGIN }, body: new Uint8Array(clip) });
    if (!sent.ok) throw new Error(`the upload was refused (${sent.status})`);
    step("upload accepted");

    assetId = await until("the asset appearing", 90, () => mux.assetIdForUpload(upload.uploadId));
    const asset = await until("processing", 180, async () => {
      const found = await mux.getAsset(assetId!);
      if (found?.status === "errored") throw new Error("Mux could not process the clip");
      return found?.status === "ready" && found.playbackId ? found : null;
    });
    step(`processed, ${Math.round(asset.durationS ?? 0)} seconds (test assets are cut to 10)`);

    const playback = await mux.createSignedPlayback({ assetId, playbackId: asset.playbackId!, media: "video" }, 300);
    const headers = { referer: `${ORIGIN}/`, origin: ORIGIN };
    const signed = await fetch(playback.src, { headers });
    if (!signed.ok || !(await signed.text()).startsWith("#EXTM3U")) throw new Error(`signed playback failed (${signed.status})`);
    step("plays with a signed address");

    const unsigned = await fetch(playback.src.split("?")[0]!, { headers });
    if (unsigned.ok) throw new Error("the video also plays without a token");
    step(`refused without the token (${unsigned.status})`);
  } finally {
    assetId ??= await mux.assetIdForUpload(upload.uploadId).catch(() => null);
    if (assetId) {
      await mux.deleteAsset(assetId);
      if (await mux.getAsset(assetId)) console.warn("The test asset is still listed. Mux removes test assets after 24 hours.");
      else step("deleted");
    } else {
      await mux.cancelUpload(upload.uploadId);
    }
  }
  console.log("PASS: upload, processing, signed playback and deletion work with real Mux.");
  console.log("NOT VERIFIED by this: webhooks, recording from a camera or screen, captions, downloads, trimming, billing.");
}

main().catch((err) => {
  console.error(`FAIL: ${err instanceof VideoProviderError ? `Mux answered with ${err.code}` : err instanceof Error ? err.message : "unknown error"}`);
  process.exit(1);
});
