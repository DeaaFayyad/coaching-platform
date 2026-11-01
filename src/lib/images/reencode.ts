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

export async function reencodeImage(file: File, quality = 0.85): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new ImageError("Please choose an image file.");
  if (file.size > MAX_INPUT_BYTES) throw new ImageError("That image is too large. Choose one under 25 MB.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageError("We couldn't read that image. Try a JPEG or PNG.");
  }

  const { width, height } = fitWithin(bitmap.width, bitmap.height);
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
