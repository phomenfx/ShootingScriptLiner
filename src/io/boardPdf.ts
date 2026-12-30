/* The pages of a storyboard PDF as pictures. Loaded only when one is imported. */
import * as pdfjs from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

/** How long the longer side of a page's picture is, in pixels. */
const LONG_SIDE_PX = 2600;

export type PagePicture = { blob: Blob; widthPx: number; heightPx: number; widthPt: number; heightPt: number };

/** Draws every page, one after another so a long file doesn't fill the memory. */
export async function pagePictures(file: Blob, onPage: (page: PagePicture, number: number, count: number) => void, longSidePx = LONG_SIDE_PX): Promise<void> {
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  try {
    for (let number = 1; number <= doc.numPages; number += 1) {
      const page = await doc.getPage(number);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: longSidePx / Math.max(size.width, size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#ffffff" }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
      if (!blob) throw new Error("A page could not be drawn.");
      onPage({ blob, widthPx: canvas.width, heightPx: canvas.height, widthPt: size.width, heightPt: size.height }, number, doc.numPages);
      canvas.width = canvas.height = 0;
      page.cleanup();
    }
  } finally {
    await doc.loadingTask.destroy();
  }
}
