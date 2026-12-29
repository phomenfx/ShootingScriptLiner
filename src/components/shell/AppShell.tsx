import { useEffect, useState, type ReactNode } from "react";
import { COLLAPSED_PANEL_WIDTH_PX, panelSides, shellMode, type SidePanel } from "../../lib/panelLayout";
import { usePrefsStore } from "../../stores/prefsStore";
import { hasOutliner, isOnSet, useSessionStore } from "../../stores/sessionStore";
import { Panel } from "./Panel";
import { PanelResizer } from "./PanelResizer";

type AppShellProps = {
  topBar: ReactNode;
  notices: ReactNode;
  properties: ReactNode;
  script: ReactNode;
  scenes: ReactNode;
  /** In place of the Outliner on the On set tab. Its takes, beside the script, are in place of Properties. */
  shots: ReactNode;
};

const TITLES: Record<SidePanel, string> = { properties: "Properties", scenes: "Outliner" };

function useWindowWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return width;
}

/**
 * The window: a top bar, then three columns. Side panels resize, collapse and
 * can swap sides; the script takes whatever is left. The window never scrolls
 * as a whole; each region scrolls by itself.
 */
export function AppShell({ topBar, notices, properties, script, scenes, shots }: AppShellProps) {
  const panels = usePrefsStore((s) => s.panels);
  // Without the Outliner the page has its room too.
  const outliner = useSessionStore(hasOutliner);
  const onSet = useSessionStore(isOnSet);
  const setPanelWidth = usePrefsStore((s) => s.setPanelWidth);
  const resetPanelWidth = usePrefsStore((s) => s.resetPanelWidth);
  const setPanelCollapsed = usePrefsStore((s) => s.setPanelCollapsed);

  const content: Record<SidePanel, ReactNode> = { properties, scenes: onSet ? shots : scenes };
  const isThere = (panel: SidePanel) => (panel === "scenes" ? outliner || onSet : !onSet);
  const sides = panelSides(panels.swapSides);
  const windowWidth = useWindowWidth();
  // Wide: each panel opens and folds by itself. Narrower: one at a time; narrowest: it slides over the script.
  const mode = shellMode(windowWidth);
  const compactPanel = useSessionStore((s) => s.compactPanel);
  const setCompactPanel = useSessionStore((s) => s.setCompactPanel);
  const openOne = onSet && compactPanel ? "scenes" : compactPanel;
  // Mid-size windows: picking a mark on the script brings its Properties into view.
  // (Picking shots in the Outliner keeps it open.)
  const selectionKey = useSessionStore((s) => (s.selection?.kind === "mark" ? s.selection.ids.join(",") : ""));
  useEffect(() => {
    if (mode === "compact" && selectionKey) setCompactPanel("properties");
  }, [selectionKey, mode, setCompactPanel]);
  const isCollapsed = (panel: SidePanel) => (mode === "wide" ? panels.collapsed[panel] : openOne !== panel);
  const toggle = (panel: SidePanel) => {
    if (mode === "wide") setPanelCollapsed(panel, !panels.collapsed[panel]);
    else setCompactPanel(openOne === panel ? null : panel);
  };
  const overlay = mode === "narrow";
  const openWidth = (panel: SidePanel) => Math.min(panels.widthPx[panel], Math.max(240, windowWidth * (overlay ? 0.85 : 0.45)));
  const columnWidth = (panel: SidePanel) =>
    isCollapsed(panel) || overlay ? COLLAPSED_PANEL_WIDTH_PX : openWidth(panel);

  const sidePanel = (side: "left" | "right") => {
    const panel = sides[side];
    if (!isThere(panel)) return null;
    const title = onSet ? "Shots" : TITLES[panel];
    const collapsed = isCollapsed(panel);
    const slides = overlay && !collapsed;
    return (
      <div
        className={`shell-side shell-side-${side}${slides ? " is-overlay" : ""}`}
        data-panel={panel}
        data-placement={slides ? "overlay" : panels.placement[panel]}
        style={slides ? ({ "--overlay-width": `${openWidth(panel)}px` } as React.CSSProperties) : undefined}
      >
        <Panel
          title={title}
          side={side}
          collapsed={collapsed}
          onToggleCollapsed={() => toggle(panel)}
        >
          {content[panel]}
        </Panel>
        {mode === "wide" && !collapsed && (
          <PanelResizer
            label={title}
            side={side}
            widthPx={panels.widthPx[panel]}
            onResize={(px) => setPanelWidth(panel, px)}
            onReset={() => resetPanelWidth(panel)}
          />
        )}
      </div>
    );
  };

  return (
    <div className="app-shell" data-shell={mode}>
      <div className="shell-top">
        {topBar}
        {notices}
      </div>
      <main
        className="shell-main"
        style={{
          gridTemplateColumns: [sides.left, null, sides.right].flatMap((panel) => (!panel ? "minmax(0, 1fr)" : isThere(panel) ? `${columnWidth(panel)}px` : [])).join(" "),
        }}
      >
        {sidePanel("left")}
        <section className="panel shell-script" aria-label="Page">
          {script}
          {/* A panel sliding over the script closes when the script is tapped. */}
          {overlay && openOne && isThere(openOne) && (
            <button type="button" className="shell-scrim" aria-label={`Close ${onSet ? "Shots" : TITLES[openOne]}`} onClick={() => setCompactPanel(null)} />
          )}
        </section>
        {sidePanel("right")}
      </main>
    </div>
  );
}
