/*
 * Follows the pointer from page to page while a line is drawn on the script.
 * At the edge of the view the script scrolls. Where the next page isn't showing,
 * holding past the end of the page turns to it.
 */
import * as commands from "../../commands";
import type { Spot } from "../../gestures/lineAcross";
import { clamp01 } from "../../lib/coords";
import { useLineDraft } from "../../stores/lineDraft";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";

type At = { clientX: number; clientY: number };

const TICK_MS = 30;
/** How long to hold past the end of a page before it turns. */
const HOLD_MS = 600;
/** This close to the edge of the view, in pixels, it scrolls. */
const EDGE_PX = 20;
const SCROLL_PX = 12;
/** A line that has gone less far than this toward the edge was only begun there. */
const BEGUN_PX = 12;

const pages = () => [...document.querySelectorAll<HTMLElement>(".pdf-page-stack[data-page]:not([data-sheet])")].filter((page) => page.offsetHeight > 0);
const numberOf = (page: HTMLElement) => Number(page.dataset.page);

/** `moved` is called when the page moved under a pointer that is still. */
export function followPages(from: Spot, first: At, moved: () => void) {
  const scrolls = usePrefsStore.getState().viewerLayoutMode === "scroll";
  const boxOf = (number: number) => pages().find((page) => numberOf(page) === number)?.getBoundingClientRect();
  const wrap = pages()[0]?.closest<HTMLElement>(".pdf-canvas-wrap");
  const left = boxOf(from.page)?.left ?? 0;
  let last = first;
  let spot = from;
  /** Which way the page was turned, until the pointer is on the new one. */
  let turned = 0;
  let heldSince = 0;

  /** The edge of the view the pointer is at: 1 at the bottom, -1 at the top. */
  const edgeAt = ({ clientY }: At) => {
    const view = wrap!.getBoundingClientRect();
    return clientY > view.bottom - EDGE_PX ? 1 : clientY < view.top + EDGE_PX ? -1 : 0;
  };

  const at = (e: At): Spot => {
    last = e;
    const under = pages().find((page) => {
      const box = page.getBoundingClientRect();
      return e.clientY >= box.top && e.clientY <= box.bottom && (scrolls || (e.clientX >= box.left && e.clientX <= box.right));
    });
    if (under && !edgeAt(e)) turned = 0;
    const page = under ? numberOf(under) : spot.page;
    const box = boxOf(page);
    if (!box) return spot;
    // Nothing is drawn on a page that was just turned to until the pointer is on it.
    const y = turned ? (turned > 0 ? 0 : 1) : (e.clientY - box.top) / box.height;
    // Straight on where the pages are under each other, and at the pointer where they are side by side.
    const beside = page !== from.page && Math.abs(box.left - left) > box.width / 2;
    spot = { page, x: beside ? clamp01((e.clientX - box.left) / box.width) : page === from.page ? (e.clientX - box.left) / box.width : from.x, y };
    return spot;
  };

  const scroll = (by: number) => {
    const before = wrap!.scrollTop;
    wrap!.scrollTop += by;
    if (wrap!.scrollTop !== before) moved();
  };

  const tick = () => {
    const box = boxOf(spot.page);
    if (!wrap || !box) return;
    const view = wrap.getBoundingClientRect();
    const gone = last.clientY - first.clientY;
    const edge = edgeAt(last) * gone > BEGUN_PX ? edgeAt(last) : 0;
    if (edge && !turned && (scrolls || (edge > 0 ? box.bottom > view.bottom : box.top < view.top))) return scroll(edge * SCROLL_PX);
    const past = scrolls ? 0 : last.clientY > box.bottom ? 1 : last.clientY < box.top ? -1 : 0;
    const next = spot.page + past;
    const turns = past !== 0 && !turned && next >= 1 && next <= useSessionStore.getState().pdfPageCount && !boxOf(next);
    if (useLineDraft.getState().turningTo !== (turns ? next : null)) useLineDraft.setState({ turningTo: turns ? next : null });
    if (!turns) {
      heldSince = 0;
      return;
    }
    heldSince ||= Date.now();
    if (Date.now() - heldSince < HOLD_MS) return;
    heldSince = 0;
    turned = past;
    spot = { ...spot, page: next, x: from.x, y: past > 0 ? 0 : 1 };
    commands.turnToPage(next);
    // A page taller than the view starts at the end the line comes in at.
    const paper = box.height;
    if (paper > wrap.clientHeight) wrap.scrollTop = past > 0 ? wrap.clientHeight / 2 : paper - wrap.clientHeight / 2;
    moved();
  };
  const timer = setInterval(tick, TICK_MS);

  return {
    /** Where on the script the pointer is. Off the pages, it is still on the one it was on. */
    at,
    stop: () => {
      clearInterval(timer);
      useLineDraft.setState({ turningTo: null });
    },
  };
}
