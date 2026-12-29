/** Sizes and rules for the two side panels of the three-column layout. */

export type SidePanel = "properties" | "scenes";

/** Where a panel sits. Only `docked` exists on desktop; the others are for the tablet layouts. */
type PanelPlacement = "docked" | "overlay" | "sheet";

export type PanelPrefs = {
  widthPx: Record<SidePanel, number>;
  collapsed: Record<SidePanel, boolean>;
  placement: Record<SidePanel, PanelPlacement>;
  /** Off: Properties left, Outliner right. On: the other way round. */
  swapSides: boolean;
  /** How much of the On set tab the takes have beside the script, 0 to 1. */
  takesShare: number;
};

export const DEFAULT_PANEL_WIDTH_PX: Record<SidePanel, number> = { properties: 300, scenes: 320 };
/** The takes start with the most room, for their table and two columns of fields. */
export const DEFAULT_TAKES_SHARE = 0.6;
export const MIN_TAKES_SHARE = 0.3;
export const MAX_TAKES_SHARE = 0.75;
export const MIN_PANEL_WIDTH_PX = 240;
export const MAX_PANEL_WIDTH_PX = 640;
/** One side panel may take at most this share of the window. */
const MAX_PANEL_WIDTH_RATIO = 0.4;
/** Width of a collapsed panel's strip. */
export const COLLAPSED_PANEL_WIDTH_PX = 34;

/** Below this window width only one side panel is open at a time. */
const COMPACT_BELOW_PX = 1100;
/** Below this the open panel slides over the script instead of pushing it aside. */
const OVERLAY_BELOW_PX = 760;

export type ShellMode = "wide" | "compact" | "narrow";

export function shellMode(windowWidth: number): ShellMode {
  return windowWidth >= COMPACT_BELOW_PX ? "wide" : windowWidth >= OVERLAY_BELOW_PX ? "compact" : "narrow";
}

export function defaultPanelPrefs(): PanelPrefs {
  return {
    widthPx: { ...DEFAULT_PANEL_WIDTH_PX },
    collapsed: { properties: false, scenes: false },
    placement: { properties: "docked", scenes: "docked" },
    swapSides: false,
    takesShare: DEFAULT_TAKES_SHARE,
  };
}

export function clampPanelWidthPx(panel: SidePanel, value: number, viewportWidth?: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_PANEL_WIDTH_PX[panel];
  let max = MAX_PANEL_WIDTH_PX;
  if (viewportWidth && Number.isFinite(viewportWidth) && viewportWidth > 0) {
    max = Math.max(MIN_PANEL_WIDTH_PX, Math.min(max, viewportWidth * MAX_PANEL_WIDTH_RATIO));
  }
  return Math.round(Math.max(MIN_PANEL_WIDTH_PX, Math.min(max, n)));
}

export function clampTakesShare(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(MIN_TAKES_SHARE, Math.min(MAX_TAKES_SHARE, value)) : DEFAULT_TAKES_SHARE;
}

/** Which panel is on which side. */
export function panelSides(swapSides: boolean): { left: SidePanel; right: SidePanel } {
  return swapSides
    ? { left: "scenes", right: "properties" }
    : { left: "properties", right: "scenes" };
}

/**
 * New width while dragging a panel's inner edge. The left panel grows when the
 * pointer moves right; the right panel grows when it moves left.
 */
export function draggedPanelWidthPx(
  side: "left" | "right",
  startWidthPx: number,
  startX: number,
  currentX: number
): number {
  const delta = currentX - startX;
  return startWidthPx + (side === "left" ? delta : -delta);
}
