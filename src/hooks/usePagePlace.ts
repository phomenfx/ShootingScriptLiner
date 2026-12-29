/**
 * Keeps a page where it is in its view. There is half a view of room over and
 * under it (see .page-room), so it starts in the middle, not at the top, and can
 * be scrolled up or down even when all of it shows. What is in the middle of the
 * view stays there when the page or the view changes size.
 */
import { useLayoutEffect, type RefObject } from "react";
import { useSessionStore } from "../stores/sessionStore";

const MIDDLE = { x: 0.5, y: 0.5 };

export function usePagePlace(wrapRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const page = wrap?.firstElementChild;
    if (!wrap || !(page instanceof HTMLElement)) return;
    // How far across and down the page the middle of the view is, from 0 to 1.
    let place = MIDDLE;
    let laidOut = "";
    const sizes = () => [wrap.clientWidth, wrap.clientHeight, wrap.scrollWidth, page.offsetHeight].join();

    const restore = () => {
      wrap.scrollLeft = place.x * wrap.scrollWidth - wrap.clientWidth / 2;
      // With half a view over the page, this is what is at the middle of the view.
      wrap.scrollTop = place.y * page.offsetHeight;
      laidOut = sizes();
    };
    const onScroll = () => {
      // A new size moves the page too. That isn't someone scrolling, and restore comes for it.
      if (sizes() !== laidOut || page.offsetHeight === 0) return;
      place = { x: (wrap.scrollLeft + wrap.clientWidth / 2) / wrap.scrollWidth, y: wrap.scrollTop / page.offsetHeight };
    };

    restore();
    const watch = new ResizeObserver(restore);
    watch.observe(wrap);
    watch.observe(page);
    wrap.addEventListener("scroll", onScroll, { passive: true });
    const stopFit = useSessionStore.subscribe((now, before) => {
      if (now.fits === before.fits) return;
      place = MIDDLE;
      restore();
    });
    return () => {
      watch.disconnect();
      wrap.removeEventListener("scroll", onScroll);
      stopFit();
    };
  }, [wrapRef]);
}
