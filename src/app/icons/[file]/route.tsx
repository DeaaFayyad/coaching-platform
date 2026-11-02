import { ImageResponse } from "next/og";
import { ICONS, ICON_BG } from "@/lib/pwa/icons";

/**
 * App icons, drawn rather than shipped as binary files: a white dumbbell on the brand colour. Maskable icons keep the
 * artwork inside the central safe zone so a platform can crop them to a circle or squircle without clipping it.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const spec = Object.hasOwn(ICONS, file) ? ICONS[file] : undefined;
  if (!spec) return new Response("Not found", { status: 404 });

  const { size, maskable } = spec;
  const art = size * (maskable ? 0.52 : 0.68); // width of the dumbbell
  const bar = art * 0.34;
  const plate = (h: number) => ({ width: art * 0.13, height: art * h, background: "#ffffff", borderRadius: art * 0.04, display: "flex" as const });

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: ICON_BG, borderRadius: maskable ? 0 : size * 0.22 }}>
        <div style={{ display: "flex", alignItems: "center", width: art, justifyContent: "center", gap: art * 0.03 }}>
          <div style={plate(0.46)} />
          <div style={plate(0.64)} />
          <div style={{ width: bar, height: art * 0.08, background: "#ffffff", display: "flex", borderRadius: art * 0.02 }} />
          <div style={plate(0.64)} />
          <div style={plate(0.46)} />
        </div>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=604800, immutable" } },
  );
}
