/** Cuts a piece out of a picture file, in the picture's pixels. Null when the piece is off the picture. */
export async function cropPicture(blob: Blob, box: { x: number; y: number; width: number; height: number }): Promise<{ blob: Blob; widthPx: number; heightPx: number } | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    const [left, top] = [Math.max(0, Math.round(box.x)), Math.max(0, Math.round(box.y))];
    const [width, height] = [Math.min(bitmap.width, Math.round(box.x + box.width)) - left, Math.min(bitmap.height, Math.round(box.y + box.height)) - top];
    if (width < 1 || height < 1) return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, left, top, width, height, 0, 0, width, height);
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, blob.type === "image/png" ? "image/png" : "image/jpeg", 0.92));
    return out && { blob: out, widthPx: width, heightPx: height };
  } finally {
    bitmap.close();
  }
}
