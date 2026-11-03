/**
 * Re-encode a photo in the browser before it ever leaves the device: it is resized and redrawn onto a canvas
 * and exported as a fresh JPEG, which drops all embedded metadata (EXIF, including GPS location and device
 * details) and applies the camera's rotation (DECISIONS.md D-022). Browser-only.
 */
export const MAX_PHOTO_EDGE = 1600;
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;

/** The size a width x height image is scaled to so that its longest edge is at most `maxEdge` (never upscaled). */
export function fitWithin(width: number, height: number, maxEdge: number = MAX_PHOTO_EDGE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export class ImageError extends Error {}

export async function reencodeImage(file: File, quality = 0.85, maxEdge: number = MAX_PHOTO_EDGE): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new ImageError("Please choose an image file.");
  if (file.size > MAX_INPUT_BYTES) throw new ImageError("That image is too large. Choose one under 25 MB.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageError("We couldn't read that image. Try a JPEG or PNG.");
  }

  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new ImageError("Your browser can't process images.");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new ImageError("We couldn't process that image.");
  return blob;
}

/**
 * Re-encode a logo in the browser: scaled to fit 512 px, redrawn onto a fresh canvas (so the file holds pixels and
 * nothing else: no metadata, no embedded script), and saved as PNG, falling back to WebP then JPEG until it is small
 * enough. SVG is not accepted: it can carry script. Browser-only.
 */
export async function reencodeLogo(file: File, maxEdge = 512, maxBytes = 480_000): Promise<{ blob: Blob; mime: "image/png" | "image/webp" | "image/jpeg" }> {
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) throw new ImageError("Use a PNG, JPEG or WebP image (SVG isn't supported).");
  if (file.size > MAX_INPUT_BYTES) throw new ImageError("That image is too large. Choose one under 25 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageError("We couldn't read that image. Try a PNG or JPEG.");
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new ImageError("Your browser can't process images.");
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const toBlob = (type: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  const png = await toBlob("image/png");
  if (png && png.size <= maxBytes) return { blob: png, mime: "image/png" };
  const webp = await toBlob("image/webp", 0.9);
  if (webp && webp.type === "image/webp" && webp.size <= maxBytes) return { blob: webp, mime: "image/webp" };
  // JPEG has no transparency: paint white behind it so a see-through logo doesn't turn black.
  const flat = document.createElement("canvas");
  flat.width = width;
  flat.height = height;
  const flatCtx = flat.getContext("2d");
  if (flatCtx) {
    flatCtx.fillStyle = "#ffffff";
    flatCtx.fillRect(0, 0, width, height);
    flatCtx.drawImage(canvas, 0, 0);
  }
  const jpeg = await new Promise<Blob | null>((resolve) => (flatCtx ? flat : canvas).toBlob(resolve, "image/jpeg", 0.85));
  if (jpeg && jpeg.size <= maxBytes) return { blob: jpeg, mime: "image/jpeg" };
  throw new ImageError("That logo is too detailed to shrink enough. Try a simpler image.");
}
