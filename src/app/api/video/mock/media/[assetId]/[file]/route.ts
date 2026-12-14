import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { currentVideoMode, getMockProvider } from "@/lib/video/provider";
import { baseType } from "@/lib/video/rules";

export const dynamic = "force-dynamic";

const THUMBNAIL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="#27272a"/><text x="160" y="34" font-family="sans-serif" font-size="15" fill="#a1a1aa" text-anchor="middle">Sample recording</text></svg>`;
const PRIVATE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

/** "bytes=100-" and friends. Null for none; "bad" for one outside the file. */
function parseRange(header: string | null, size: number): { start: number; end: number } | "bad" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return null;
  const start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  return start > end || start >= size ? "bad" : { start, end };
}

/** The mock provider's playback addresses: a signed, expiring token, byte ranges (Safari insists), never cached. */
export async function GET(request: Request, { params }: { params: Promise<{ assetId: string; file: string }> }) {
  if (currentVideoMode() !== "mock") return NextResponse.json({ error: "not_found" }, { status: 404 });
  const { assetId, file } = await params;
  const provider = getMockProvider();
  const token = new URL(request.url).searchParams.get("token");
  const download = await provider.checkToken(token, assetId, "download");
  if (!download && !(await provider.checkToken(token, assetId, "view"))) return NextResponse.json({ error: "unauthorised" }, { status: 401 });

  if (file === "thumbnail.svg") return new Response(THUMBNAIL, { headers: { ...PRIVATE, "Content-Type": "image/svg+xml" } });
  if (file !== "media") return NextResponse.json({ error: "not_found" }, { status: 404 });

  const media = await provider.readMedia(assetId, download ? "recording" : undefined);
  if (!media) return NextResponse.json({ error: "not_found" }, { status: 404 });
  // Files kept in a bucket are fetched from it directly, over a link that lasts a few minutes.
  if ("url" in media) return new Response(null, { status: 302, headers: { ...PRIVATE, Location: media.url } });

  const type = baseType(media.asset.mimeType);
  const range = parseRange(request.headers.get("range"), media.size);
  if (range === "bad") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${media.size}` } });
  const { start, end } = range ?? { start: 0, end: media.size - 1 };
  const body = Readable.toWeb(createReadStream(/* turbopackIgnore: true */ media.path, { start, end })) as ReadableStream;
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      ...PRIVATE,
      "Content-Type": type,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${media.size}` } : {}),
      ...(download ? { "Content-Disposition": `attachment; filename="recording.${type.split("/")[1]}"` } : {}),
    },
  });
}
