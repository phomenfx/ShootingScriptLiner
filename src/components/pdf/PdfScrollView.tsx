import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useMountedPageRange } from "../../hooks/useMountedPageRange";
import { usePdfPageScale } from "../../hooks/usePdfPageScale";
import {
  getFirstPageSizeAtScale,
  PDF_PAGE_GAP_PX,
  PDF_PAGE_PAD_X,
  PDF_SCROLL_PAD_Y,
} from "../../lib/pdfViewport";
import { PdfPageStack } from "./PdfPageStack";
import { usePrefsStore } from "../../stores/prefsStore";

type Props = {
  pdf: PDFDocumentProxy;
  pageCount: number;
  activePage: number;
  zoomPercent: number;
  scrollToPage: number | null;
  onScrollToPageDone: () => void;
  onFocusPage: (page: number) => void;
  /** Another page came to the middle while scrolling. */
  onReadPage: (page: number) => void;
  wrapRef: React.RefObject<HTMLDivElement | null>;
};

/** A pause this long in the scrolling means a jump to a page has arrived. */
const JUMP_PAUSE_MS = 200;

export function PdfScrollView({
  pdf,
  pageCount,
  activePage,
  zoomPercent,
  scrollToPage,
  onScrollToPageDone,
  onFocusPage,
  onReadPage,
  wrapRef,
}: Props) {
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  /** When the last scroll of a jump to a page happened. */
  const jumping = useRef(0);
  const [pageStridePx, setPageStridePx] = useState(0);
  const maxMountedPdfPages = usePrefsStore((s) => s.maxMountedPdfPages);
  const { scale } = usePdfPageScale(wrapRef, pdf, zoomPercent, {
    pagesAcross: 1,
    padX: PDF_PAGE_PAD_X,
    padY: PDF_SCROLL_PAD_Y,
  });

  useEffect(() => {
    let cancelled = false;
    void getFirstPageSizeAtScale(pdf, scale).then((s) => {
      if (!cancelled) {
        setPageStridePx(s.height + PDF_PAGE_GAP_PX);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, scale]);

  const { start, end } = useMountedPageRange(
    wrapRef,
    pageCount,
    pageStridePx,
    maxMountedPdfPages
  );

  useEffect(() => {
    if (scrollToPage == null || scrollToPage < 1) return;
    const slot = slotRefs.current.get(scrollToPage);
    jumping.current = Date.now();
    slot?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    onScrollToPageDone();
  }, [scrollToPage, onScrollToPageDone]);

  // The current page follows the one in the middle of the view, except while the view glides to a chosen page.
  const ready = pageCount > 0 && pageStridePx > 0;
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!ready || !wrap) return;
    const onScroll = () => {
      if (Date.now() - jumping.current < JUMP_PAUSE_MS) {
        jumping.current = Date.now();
        return;
      }
      const frame = wrap.getBoundingClientRect();
      const middle = (frame.top + frame.bottom) / 2;
      for (const [page, slot] of slotRefs.current) {
        const r = slot.getBoundingClientRect();
        if (r.top <= middle && r.bottom > middle) return onReadPage(page);
      }
    };
    wrap.addEventListener("scroll", onScroll, { passive: true });
    return () => wrap.removeEventListener("scroll", onScroll);
  }, [wrapRef, ready, onReadPage]);

  if (pageCount <= 0 || pageStridePx <= 0) {
    return (
      <div className="pdf-canvas-wrap pdf-scroll-wrap" ref={wrapRef}>
        <p className="pdf-hint">Loading pages…</p>
      </div>
    );
  }

  return (
    <div className="pdf-canvas-wrap pdf-scroll-wrap" ref={wrapRef}>
      <div className="pdf-scroll-column">
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => {
          const mounted = pageNum >= start && pageNum <= end;
          return (
            <div
              key={pageNum}
              ref={(el) => {
                if (el) slotRefs.current.set(pageNum, el);
                else slotRefs.current.delete(pageNum);
              }}
              className="pdf-scroll-slot"
              style={{ minHeight: pageStridePx }}
            >
              {mounted ? (
                <PdfPageStack
                  pdf={pdf}
                  pageNum={pageNum}
                  scale={scale}
                  isActive={activePage === pageNum}
                  onFocus={() => onFocusPage(pageNum)}
                  updatePageHeightPt={activePage === pageNum}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
