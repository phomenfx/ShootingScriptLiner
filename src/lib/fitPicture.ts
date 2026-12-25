/*
 * Pictures as the project keeps them. Phone photos are far larger than a page
 * or a frame can show, and make saving, opening and scrolling slow, so big ones
 * are drawn smaller. Photos turned by a note in the file (EXIF) are drawn
 * upright, since not everything that shows a picture reads that note.
 */

/** How long the longer side may be, in pixels: about 300 to the inch across a Letter page. */
export const PICTURE_LONG_PX = 2600;
/** A file larger than this is saved again, even when its size in pixels is fine. */
const HEAVY_BYTES = 2_000_000;
const JPEG_QUALITY = 0.88;

export type PictureType = "image/jpeg" | "image/png";
export type Picture = { blob: Blob; widthPx: number; heightPx: number };

/** Whether a picture is worth making smaller. */
export const isLargePicture = (widthPx: number, heightPx: number, bytes: number): boolean => Math.max(widthPx, heightPx) > PICTURE_LONG_PX || bytes > HEAVY_BYTES;

/** How a JPEG says it is turned: 1 is upright, 2 to 8 turned or mirrored. */
export function jpegTurn(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return 1;
  for (let at = 2; at + 4 <= view.byteLength; ) {
    const marker = view.getUint16(at);
    const length = view.getUint16(at + 2);
    if ((marker & 0xff00) !== 0xff00 || marker === 0xffda || length < 2) return 1;
    if (marker !== 0xffe1 || at + 18 > view.byteLength || view.getUint32(at + 4) !== 0x45786966) {
      at += 2 + length;
      continue;
    }
    const start = at + 10;
    const little = view.getUint16(start) === 0x4949;
    const list = start + view.getUint32(start + 4, little);
    if (list + 2 > view.byteLength) return 1;
    for (let i = 0; i < view.getUint16(list, little); i += 1) {
      const entry = list + 2 + i * 12;
      if (entry + 12 > view.byteLength) return 1;
      if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) || 1;
    }
    return 1;
  }
  return 1;
}

function isSolid(context: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = context.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 255) return false;
  return true;
}

/**
 * A picture ready to keep: as it is when it's small and upright, otherwise drawn
 * again. See-through pictures stay PNG. With `keepType` the kind of file never changes.
 */
export async function fitPicture(file: Blob, keepType = false): Promise<Picture> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = bitmap;
    const asIs: Picture = { blob: file, widthPx: width, heightPx: height };
    // The note about turning is near the start of the file.
    const turned = file.type !== "image/png" && jpegTurn(new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())) > 1;
    if (!turned && !isLargePicture(width, height, file.size)) return asIs;

    const scale = Math.min(1, PICTURE_LONG_PX / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return asIs;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const draw = (type: PictureType) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, JPEG_QUALITY));
    const isPng = file.type === "image/png";
    const drawn: (Blob | null)[] = [];
    if (isPng) drawn.push(await draw("image/png"));
    if (!isPng || (!keepType && isSolid(context, canvas.width, canvas.height))) drawn.push(await draw("image/jpeg"));
    const { width: widthPx, height: heightPx } = canvas;
    canvas.width = canvas.height = 0;
    const best = drawn.filter((blob): blob is Blob => !!blob).sort((a, b) => a.size - b.size)[0];
    if (!best || (!turned && best.size >= file.size * 0.9)) return asIs;
    return { blob: best, widthPx, heightPx };
  } finally {
    bitmap.close();
  }
}
