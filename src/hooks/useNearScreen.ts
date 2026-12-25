import { useLayoutEffect, useState, type RefObject } from "react";

/** How far outside the part that scrolls still counts, in pixels: what comes next is ready before it shows. */
const AHEAD_PX = 600;

/**
 * Whether something is on screen or about to be scrolled there. `scroller` and
 * `section` are selectors around it: what scrolls, and a part of the list that
 * can be ruled out as a whole.
 */
export function useNearScreen(ref: RefObject<Element | null>, scroller: string, section: string): boolean {
  const [near, setNear] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    const root = el?.closest(scroller) ?? null;
    if (!el) return;
    const frame = (root ?? document.documentElement).getBoundingClientRect();
    const isNear = (at: DOMRect) => at.bottom >= frame.top - AHEAD_PX && at.top <= frame.bottom + AHEAD_PX && at.right >= frame.left - AHEAD_PX && at.left <= frame.right + AHEAD_PX;
    // Looked up once right away, so what opens on screen is there from the first moment.
    const part = el.closest(section);
    setNear((!part || isNear(part.getBoundingClientRect())) && isNear(el.getBoundingClientRect()));
    const watcher = new IntersectionObserver((seen) => setNear(seen[seen.length - 1]!.isIntersecting), { root, rootMargin: `${AHEAD_PX}px` });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [ref, scroller, section]);
  return near;
}
