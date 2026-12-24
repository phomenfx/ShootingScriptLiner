import { useLayoutEffect, useRef, type RefObject } from "react";
import { useSessionStore } from "../../stores/sessionStore";
import { placeOf, scrollFor, type Place, type PlacedRow } from "../../lib/keepPlace";

/** Where the last open view (List or Table) was. Not saved. */
let lastPlace: Place | null = null;

/** The rows of a view, measured from the top of the visible area (below a sticky header). */
function measure(box: HTMLElement): { rows: PlacedRow[]; height: number } {
  const area = box.getBoundingClientRect();
  const top = area.top + (box.querySelector("thead")?.getBoundingClientRect().height ?? 0);
  let scene: string | undefined;
  const rows = [...box.querySelectorAll<HTMLElement>("[data-shot-id], [data-scene-id]")].map((el): PlacedRow => {
    const rect = el.getBoundingClientRect();
    const place = { top: rect.top - top, bottom: rect.bottom - top };
    const shotId = el.dataset.shotId;
    if (!shotId) scene = el.dataset.sceneId;
    return shotId ? { id: shotId, sceneId: scene, ...place } : { id: scene!, ...place };
  });
  return { rows, height: area.bottom - top };
}

/**
 * Put right after a view's scrolling box: opens it where the other view was,
 * and remembers its place when it closes.
 */
export function KeepPlace({ box, selectedId }: { box: RefObject<HTMLElement | null>; selectedId?: string }) {
  const selected = useRef(selectedId);
  useLayoutEffect(() => {
    selected.current = selectedId;
  }, [selectedId]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const { rows, height } = measure(el);
    el.scrollTop += scrollFor(lastPlace, rows, height, selected.current);
    const remember = () => {
      const now = measure(el);
      lastPlace = placeOf(now.rows, now.height, selected.current) ?? lastPlace;
    };
    // Switching views: measure before the page starts to change.
    const view = useSessionStore.getState().scenesView;
    const stop = useSessionStore.subscribe((s, before) => {
      if (before.scenesView === view && s.scenesView !== view) remember();
    });
    return () => {
      stop();
      if (useSessionStore.getState().scenesView === view) remember(); // the panel closed
    };
  }, [box]);
  return null;
}
