import type { Page } from "@playwright/test";

/**
 * Real picture and video files made in the browser itself (no ffmpeg needed): a JPEG drawn on a canvas, and a few seconds of WebM
 * recorded from an animated canvas. They stand in for what a phone's camera hands the page.
 */
export async function makeMedia(page: Page): Promise<{ jpeg: Buffer; webm: Buffer }> {
  const { jpeg, webm } = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext("2d")!;
    const paint = (t: number) => {
      ctx.fillStyle = `hsl(${(t * 40) % 360} 60% 45%)`;
      ctx.fillRect(0, 0, 320, 240);
      ctx.fillStyle = "#fff";
      ctx.font = "28px sans-serif";
      ctx.fillText(`e2e ${t.toFixed(1)}`, 90, 130);
    };
    paint(0);
    const jpegBlob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.8));
    const stream = canvas.captureStream(15);
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.start(200);
    const t0 = performance.now();
    await new Promise<void>((resolve) => {
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        paint(t);
        if (t < 2) requestAnimationFrame(tick);
        else resolve();
      };
      tick();
    });
    rec.stop();
    await stopped;
    const toB64 = async (b: Blob) => {
      const buf = new Uint8Array(await b.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    };
    return { jpeg: await toB64(jpegBlob), webm: await toB64(new Blob(chunks, { type: "video/webm" })) };
  });
  return { jpeg: Buffer.from(jpeg, "base64"), webm: Buffer.from(webm, "base64") };
}
