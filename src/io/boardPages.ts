/* The pages of storyboards made elsewhere, from photos, scans or PDFs, as pictures to cut up. */
import { cutBox } from "../lib/boardCut";
import { findBoxes, within, type Quad } from "../lib/findBoxes";
import type { Picture } from "../lib/fitPicture";

/** Larger than the pictures a project keeps: only pieces of it are kept. */
const PAGE_LONG_PX = 4000;
/** The boxes are looked for in a small copy. */
const LOOK_LONG_PX = 900;

export type BoardPage = Picture & { name: string };

const isPdf = (file: File): boolean => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Reads files one after another, and gives each page as soon as it is there. */
export async function readBoardPages(files: File[], onPage: (page: BoardPage) => void, onBad: (file: File) => void): Promise<void> {
  for (const file of files) {
    try {
      const name = file.name.replace(/\.[^.]+$/, "");
      if (isPdf(file)) {
        const { pagePictures } = await import("./boardPdf");
        await pagePictures(file, ({ blob, widthPx, heightPx }, number, count) => onPage({ blob, widthPx, heightPx, name: count > 1 ? `${name}, page ${number}` : name }), PAGE_LONG_PX);
      } else {
        const canvas = await drawn(file, PAGE_LONG_PX);
        onPage({ blob: await jpeg(canvas, 0.95), widthPx: canvas.width, heightPx: canvas.height, name });
      }
    } catch {
      onBad(file);
    }
  }
}

/** A picture on a canvas, upright, and no longer than asked. See-through parts are white paper. */
async function drawn(picture: Blob, longPx: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(picture);
  try {
    const scale = Math.min(1, longPx / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

const jpeg = (canvas: HTMLCanvasElement, quality: number): Promise<Blob> =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made."))), "image/jpeg", quality));

/** Lines drawn by hand wobble, so the boxes are taken this much inside them. */
const INSIDE = 0.012;

/** The boxes drawn on a page, in its pixels. */
export async function boxesOnPage(page: BoardPage): Promise<Quad[]> {
  const canvas = await drawn(page.blob, LOOK_LONG_PX);
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const gray = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < gray.length; i += 1) gray[i] = 0.3 * data[i * 4]! + 0.59 * data[i * 4 + 1]! + 0.11 * data[i * 4 + 2]!;
  const k = page.widthPx / canvas.width;
  return (await findBoxes(gray, canvas.width, canvas.height)).map((box) => {
    const [near, far] = [INSIDE, 1 - INSIDE];
    return [within(box, near, near), within(box, far, near), within(box, far, far), within(box, near, far)].map(([x, y]) => [x * k, y * k]) as Quad;
  });
}

/** The drawings in the boxes of a page, each a picture of its own. */
export async function cutPage(page: BoardPage, boxes: Quad[]): Promise<Picture[]> {
  const canvas = await drawn(page.blob, PAGE_LONG_PX);
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  const out: Picture[] = [];
  for (const box of boxes) {
    const { data, width, height } = cutBox(pixels, box);
    canvas.width = width;
    canvas.height = height;
    const piece = new ImageData(width, height);
    piece.data.set(data);
    canvas.getContext("2d")!.putImageData(piece, 0, 0);
    out.push({ blob: await jpeg(canvas, 0.9), widthPx: width, heightPx: height });
  }
  return out;
}
