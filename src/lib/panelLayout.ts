/** Sizes and rules for the two side panels and the page between, over or under them. */

export type SidePanel = "properties" | "scenes";

/** Where a part that can be sized is. Its edge toward the others is dragged. */
export type PanelSide = "left" | "right" | "top" | "bottom";

/** What has a share of the room, not a width: the takes beside the script, and the page over or under the panels, which On set has its own for. */
export type Shared = "takes" | "page" | "onSetPage";

/** Where a panel sits. Only `docked` exists on desktop; the others are for the tablet layouts. */
type PanelPlacement = "docked" | "overlay" | "sheet";

export type PanelPrefs = {
  widthPx: Record<SidePanel, number>;
  collapsed: Record<SidePanel, boolean>;
  placement: Record<SidePanel, PanelPlacement>;
  /** Off: Properties left, Outliner right. On: the other way round. */
  swapSides: boolean;
  /** In a window that is taller than wide. Off: the page is under the panels. */
  pageOnTop: boolean;
  /** From 0 to 1. */
  share: Record<Shared, number>;
};

export const DEFAULT_PANEL_WIDTH_PX: Record<SidePanel, number> = { properties: 300, scenes: 320 };
/** The takes start with the most room, for their table and two columns of fields. Elsewhere the page does. */
export const DEFAULT_SHARE: Record<Shared, number> = { takes: 0.6, page: 2 / 3, onSetPage: 0.5 };
/** What the page started with on every tab before. */
const OLD_PAGE_SHARE = 0.5;
export const MIN_SHARE = 0.3;
export const MAX_SHARE = 0.75;
/** The Outliner can go down to its numbers and icons. */
export const MIN_PANEL_WIDTH_PX: Record<SidePanel, number> = { properties: 240, scenes: 88 };
export const MAX_PANEL_WIDTH_PX = 640;
/** One side panel may take at most this share of the window. */
const MAX_PANEL_WIDTH_RATIO = 0.4;
/** What is between the panels, as --panel-gap. */
export const PANEL_GAP_PX = 8;
/** Width of a collapsed panel's strip. */
export const COLLAPSED_PANEL_WIDTH_PX = 34;

/** Below this window width only one side panel is open at a time. */
const COMPACT_BELOW_PX = 1100;
/** Below this the open panel slides over the script instead of pushing it aside. */
const OVERLAY_BELOW_PX = 760;

/** In an upright window, the list has at most this share of the width, */
const UPRIGHT_LIST_RATIO = 0.34;
/** and below this window width only its numbers and icons, so the fields beside it have room. */
const PHONE_BELOW_PX = 600;

export type ShellMode = "wide" | "compact" | "narrow" | "upright";

/** A window that is taller than wide has the page and the panels one over the other. */
export function shellMode(windowWidth: number, windowHeight: number): ShellMode {
  if (windowHeight > windowWidth && windowWidth < COMPACT_BELOW_PX) return "upright";
  return windowWidth >= COMPACT_BELOW_PX ? "wide" : windowWidth >= OVERLAY_BELOW_PX ? "compact" : "narrow";
}

export function defaultPanelPrefs(): PanelPrefs {
  return {
    widthPx: { ...DEFAULT_PANEL_WIDTH_PX },
    collapsed: { properties: false, scenes: false },
    placement: { properties: "docked", scenes: "docked" },
    swapSides: false,
    pageOnTop: false,
    share: { ...DEFAULT_SHARE },
  };
}

export function clampPanelWidthPx(panel: SidePanel, value: number, viewportWidth?: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_PANEL_WIDTH_PX[panel];
  let max = MAX_PANEL_WIDTH_PX;
  if (viewportWidth && Number.isFinite(viewportWidth) && viewportWidth > 0) {
    max = Math.max(MIN_PANEL_WIDTH_PX[panel], Math.min(max, viewportWidth * MAX_PANEL_WIDTH_RATIO));
  }
  return Math.round(Math.max(MIN_PANEL_WIDTH_PX[panel], Math.min(max, n)));
}

export function clampShare(part: Shared, value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(MIN_SHARE, Math.min(MAX_SHARE, value)) : DEFAULT_SHARE[part];
}

/** Saved shares. One share was for the page on every tab before, and nobody had picked it while it was the usual one. */
export function readShares(saved: Partial<Record<Shared, unknown>> = {}): Record<Shared, number> {
  const { takes, page, onSetPage = page } = saved;
  return { takes: clampShare("takes", takes), page: clampShare("page", page === OLD_PAGE_SHARE ? undefined : page), onSetPage: clampShare("onSetPage", onSetPage) };
}

/** How wide the list is in an upright window, and whether that is all it can be. */
export function uprightListWidthPx(widthPx: number, windowWidth: number): { px: number; fixed: boolean } {
  const fixed = windowWidth < PHONE_BELOW_PX;
  return { px: fixed ? MIN_PANEL_WIDTH_PX.scenes : Math.round(Math.min(widthPx, windowWidth * UPRIGHT_LIST_RATIO)), fixed };
}

/** Which panel is on which side. */
export function panelSides(swapSides: boolean): { left: SidePanel; right: SidePanel } {
  return swapSides
    ? { left: "scenes", right: "properties" }
    : { left: "properties", right: "scenes" };
}

/** New size while dragging the edge of a part: it grows when the pointer moves away from its own side. */
export function draggedSizePx(side: PanelSide, startPx: number, start: number, current: number): number {
  const delta = current - start;
  return startPx + (side === "left" || side === "top" ? delta : -delta);
}
