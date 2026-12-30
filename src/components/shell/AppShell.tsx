import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useShellMode } from "../../hooks/useShellMode";
import { COLLAPSED_PANEL_WIDTH_PX, MIN_PANEL_WIDTH_PX, PANEL_GAP_PX, panelSides, uprightListWidthPx, type SidePanel } from "../../lib/panelLayout";
import { usePrefsStore } from "../../stores/prefsStore";
import { hasOutliner, isOnSet, useSessionStore } from "../../stores/sessionStore";
import { Panel } from "./Panel";
import { PanelResizer } from "./PanelResizer";
import { ShareResizer } from "./ShareResizer";

type AppShellProps = {
  topBar: ReactNode;
  notices: ReactNode;
  properties: ReactNode;
  script: ReactNode;
  scenes: ReactNode;
  /** For the Outliner's title bar. */
  scenesTools: ReactNode;
  /** In place of Properties on the On set tab. */
  takes: ReactNode;
  /** In place of the Outliner on the On set tab. */
  shots: ReactNode;
};

/** The height the page and the panels over or under it share. */
function useHeight() {
  const ref = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(() => setHeight(ref.current?.clientHeight ?? 0));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return { ref, height };
}

/**
 * The window: a top bar, then three columns. Side panels resize, collapse and
 * can swap sides; the script takes whatever is left. In a window that is taller
 * than wide the two panels are side by side over the page, or under it. The
 * window never scrolls as a whole; each region scrolls by itself.
 */
export function AppShell({ topBar, notices, properties, script, scenes, scenesTools, takes, shots }: AppShellProps) {
  const panels = usePrefsStore((s) => s.panels);
  const rowColors = usePrefsStore((s) => s.rowColors);
  // Without the Outliner the page has its room too.
  const outliner = useSessionStore(hasOutliner);
  const onSet = useSessionStore(isOnSet);
  const setPanelWidth = usePrefsStore((s) => s.setPanelWidth);
  const resetPanelWidth = usePrefsStore((s) => s.resetPanelWidth);
  const setPanelCollapsed = usePrefsStore((s) => s.setPanelCollapsed);

  const content: Record<SidePanel, ReactNode> = onSet ? { properties: takes, scenes: shots } : { properties, scenes };
  const titles: Record<SidePanel, string> = onSet ? { properties: "Takes", scenes: "Shots" } : { properties: "Properties", scenes: "Outliner" };
  const isThere = (panel: SidePanel) => panel === "properties" || outliner || onSet;
  const sides = panelSides(panels.swapSides);
  // Wide or upright: each panel opens and folds by itself. Narrower: one at a time; narrowest: it slides over the script.
  const { mode, width: windowWidth } = useShellMode();
  const both = mode === "wide" || mode === "upright";
  const compactPanel = useSessionStore((s) => s.compactPanel);
  const setCompactPanel = useSessionStore((s) => s.setCompactPanel);
  // Mid-size windows: picking a mark on the script brings its Properties into view.
  // (Picking shots in the Outliner keeps it open.)
  const selectionKey = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids.join(",") : ""));
  useEffect(() => {
    if (mode === "compact" && selectionKey) setCompactPanel("properties");
  }, [selectionKey, mode, setCompactPanel]);
  const isCollapsed = (panel: SidePanel) => (both ? panels.collapsed[panel] : compactPanel !== panel);
  const toggle = (panel: SidePanel) => {
    if (both) setPanelCollapsed(panel, !panels.collapsed[panel]);
    else setCompactPanel(compactPanel === panel ? null : panel);
  };
  const overlay = mode === "narrow";
  // With both folded the page has the whole height, between them.
  const upright = mode === "upright" && (Object.keys(titles) as SidePanel[]).some((panel) => isThere(panel) && !isCollapsed(panel));
  const listWidth = uprightListWidthPx(panels.widthPx.scenes, windowWidth);
  const openWidth = (panel: SidePanel) =>
    upright ? listWidth.px : Math.min(panels.widthPx[panel], Math.max(MIN_PANEL_WIDTH_PX.properties, windowWidth * (overlay ? 0.85 : 0.45)));
  const columnWidth = (panel: SidePanel) => (!isThere(panel) ? 0 : isCollapsed(panel) || overlay ? COLLAPSED_PANEL_WIDTH_PX : openWidth(panel));
  // The takes go by the room there is, not by a width of their own: they share it with the script, or fill what the list leaves.
  const isShared = (panel: SidePanel) => onSet && panel === "properties" && !overlay && !isCollapsed(panel);
  const fills = (panel: SidePanel) => upright && !isCollapsed(panel) && (panel === "properties" || isCollapsed("properties"));
  const sharing = isShared("properties") && !upright;

  const { ref: main, height } = useHeight();
  const share = panels.share;
  const pagePart = onSet ? "onSetPage" : "page";
  const page = share[pagePart];
  const track = (part: number) => `minmax(0, ${part}fr)`;
  const column = (panel: SidePanel) => (!isThere(panel) ? [] : fills(panel) ? track(1) : isShared(panel) ? track(share.takes) : `${columnWidth(panel)}px`);
  const rows = panels.pageOnTop ? [page, 1 - page] : [1 - page, page];
  const layout: CSSProperties = upright
    ? { gridTemplateColumns: [column(sides.left), column(sides.right)].flat().join(" "), gridTemplateRows: rows.map(track).join(" ") }
    : { gridTemplateColumns: [column(sides.left), track(sharing ? 1 - share.takes : 1), column(sides.right)].flat().join(" ") };

  const resizer = (panel: SidePanel, side: "left" | "right") => {
    if (isCollapsed(panel) || overlay) return null;
    if (isShared(panel)) return upright ? null : <ShareResizer part="takes" label={titles[panel]} side={side} bothPx={windowWidth - 4 * PANEL_GAP_PX - columnWidth("scenes")} />;
    if (upright ? fills(panel) || listWidth.fixed : mode !== "wide") return null;
    return (
      <PanelResizer
        label={titles[panel]}
        side={side}
        widthPx={openWidth(panel)}
        min={MIN_PANEL_WIDTH_PX[panel]}
        onResize={(px) => setPanelWidth(panel, upright ? uprightListWidthPx(px, windowWidth).px : px)}
        onReset={() => resetPanelWidth(panel)}
      />
    );
  };

  const sidePanel = (side: "left" | "right") => {
    const panel = sides[side];
    if (!isThere(panel)) return null;
    const collapsed = isCollapsed(panel);
    const slides = overlay && !collapsed;
    return (
      <div
        className={`shell-side shell-side-${side}${slides ? " is-overlay" : ""}`}
        data-panel={panel}
        data-placement={slides ? "overlay" : panels.placement[panel]}
        style={slides ? ({ "--overlay-width": `${openWidth(panel)}px` } as CSSProperties) : undefined}
      >
        <Panel title={titles[panel]} side={side} collapsed={collapsed} onToggleCollapsed={() => toggle(panel)} tools={panel === "scenes" && !onSet && scenesTools}>
          {content[panel]}
        </Panel>
        {resizer(panel, side)}
      </div>
    );
  };

  return (
    <div className={rowColors ? "app-shell" : "app-shell plain-rows"} data-shell={mode === "upright" && !upright ? "wide" : mode}>
      <div className="shell-top">
        {topBar}
        {notices}
      </div>
      <main ref={main} className={panels.pageOnTop ? "shell-main page-on-top" : "shell-main"} style={layout}>
        {sidePanel("left")}
        <section className="panel shell-script" aria-label="Page">
          {script}
          {/* A panel sliding over the script closes when the script is tapped. */}
          {overlay && compactPanel && isThere(compactPanel) && (
            <button type="button" className="shell-scrim" aria-label={`Close ${titles[compactPanel]}`} onClick={() => setCompactPanel(null)} />
          )}
        </section>
        {sidePanel("right")}
        {upright && <ShareResizer part={pagePart} label="the page" side={panels.pageOnTop ? "top" : "bottom"} bothPx={height - 3 * PANEL_GAP_PX} />}
      </main>
    </div>
  );
}
