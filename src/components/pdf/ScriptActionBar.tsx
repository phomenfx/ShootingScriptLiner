import { useShellMode } from "../../hooks/useShellMode";
import { Copy, CornerUpRight, GripVertical, Menu as MenuIcon, Merge, Pin, Scissors, SlidersHorizontal, Trash2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ColorInput } from "../ColorInput";
import * as commands from "../../commands";
import { actionBarPosition, shiftActionBar, type Bounds, type Obstacle } from "../../lib/actionBarLayout";
import { shotName } from "../../model/captions";
import { findShot } from "../../model/edits";
import { SWATCHES } from "../../model/colors";
import { applyColor } from "../properties/ColorBar";
import { listScenes } from "../../model/shotList";
import { usePrefsStore } from "../../stores/prefsStore";
import { useDrawing, useSheetRef } from "../../stores/drawing";
import { useSessionStore } from "../../stores/sessionStore";
import { arrangeLists } from "../arrangeMenu";
import { planActions } from "../planMenu";
import { Menu, type MenuEntry } from "../topbar/Menu";
import { keysFor, useShortcutKeys, withKey } from "../../hooks/useShortcutKeys";

type Props = {
  /** The selected marks (one or several). */
  markIds: string[];
  shotId?: string;
  isLine: boolean;
  /** Around the selected marks. It sits beside them until dragged. */
  bounds: Bounds;
  /** What else is on the page: it goes to the side where it covers the least. */
  obstacles: Obstacle[];
  pageWidth: number;
  pageHeight: number;
};

/** Color, a menu with copy, paste and link to shot, then duplicate, rejoin, split, lock and delete beside the selected mark. */
export function ScriptActionBar({ markIds, shotId, isLine, bounds, obstacles, pageWidth, pageHeight }: Props) {
  // How wide it is depends on what is selected, so it is measured, and sits as near as it can.
  const barRef = useRef<HTMLDivElement>(null);
  const [barWidth, setBarWidth] = useState<number>();
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => setBarWidth(bar.offsetWidth);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(bar);
    return () => sizes.disconnect();
  }, []);
  const { left: anchorLeft, top: anchorTop } = actionBarPosition(bounds, pageWidth, pageHeight, barWidth, undefined, obstacles);
  useShortcutKeys(); // redraw when a key changes
  const project = useDrawing();
  const onScript = useSheetRef() === null;
  const markId = markIds[0]!;
  const several = markIds.length > 1;
  // On the narrowest windows Properties slides over the script, so it opens from here.
  const narrow = useShellMode().mode === "narrow";
  const allLocked = markIds.every((id) => project.marks.find((m) => m.id === id)?.locked);
  const offset = useSessionStore((s) => s.actionBarOffset);
  const setOffset = useSessionStore((s) => s.setActionBarOffset);
  const mark = project.marks.find((m) => m.id === markId);
  // The color shown: the mark's own, else its shot's (a locked mark recolors the shot).
  const color = mark && mark.kind !== "image" ? (mark.color ?? findShot(project, mark.shotId)?.shot.color ?? project.settings.general.newShotColor) : null;
  const follows = !!mark && mark.kind !== "image" && mark.color === undefined && !!findShot(project, mark.shotId);
  const pointCount = mark?.kind === "line" ? mark.points.length : 0;
  const canPaste = useSessionStore((s) => !!s.clipboard?.length || !!s.outlineClipboard);
  // The preset swatches open above the bar; a click outside or Escape closes them.
  const [swatchesOpen, setSwatchesOpen] = useState(false);
  // Where the preset swatches open: below suits systems whose color picker opens above.
  const swatchesBelow = usePrefsStore((s) => s.actionBarSwatches) === "below";
  const colorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!swatchesOpen) return;
    const away = (e: PointerEvent) => {
      if (!colorRef.current?.contains(e.target as Node)) setSwatchesOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSwatchesOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [swatchesOpen]);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const place = shiftActionBar(
    { left: anchorLeft, top: anchorTop },
    offset,
    pageWidth,
    pageHeight,
    barWidth
  );

  const shots = listScenes(project).flatMap((listed) =>
    listed.shots.map((item) => ({
      id: item.shot.id,
      label: shotName(project, {
        scene: listed.scene,
        shot: item.shot,
        sceneIndex: listed.sceneIndex,
        shotIndex: item.shotIndex,
      }),
    }))
  );
  const own = planActions(project.marks.filter((m) => markIds.includes(m.id)));
  const entries: MenuEntry[] = [
    {
      kind: "radio",
      label: "Not linked",
      checked: !shotId,
      onSelect: () => commands.linkMarksToShot(markIds, ""),
    },
    ...shots.map(
      (shot): MenuEntry => ({
        kind: "radio",
        label: shot.label,
        checked: shot.id === shotId,
        onSelect: () => commands.linkMarksToShot(markIds, shot.id),
      })
    ),
  ];

  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    drag.current = { x: e.clientX, y: e.clientY, left: place.left, top: place.top };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    if (!start) return;
    const next = shiftActionBar(
      { left: start.left + (e.clientX - start.x), top: start.top + (e.clientY - start.y) },
      { x: 0, y: 0 },
      pageWidth,
      pageHeight,
      barWidth
    );
    setOffset({ x: next.left - anchorLeft, y: next.top - anchorTop });
  };

  const onHandleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <div
      ref={barRef}
      className="script-actionbar"
      style={{ left: place.left, top: place.top }}
      role="toolbar"
      aria-label="Mark actions"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        className="script-actionbar-handle"
        title="Move"
        aria-label="Move action bar"
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={onHandleUp}
      >
        <GripVertical size={12} strokeWidth={1.75} />
      </div>
      {color && (
        <div className="script-actionbar-colorwrap" ref={colorRef}>
          {/* Opens the color picker below and the preset swatches above. */}
          <label
            className={`script-iconbtn script-actionbar-color${swatchesOpen ? " on" : ""}`}
            title={follows ? "Color (changes the shot's color)" : "Color"}
            onClick={() => setSwatchesOpen(true)}
          >
            <span className="color-bar-chip" style={{ background: color }} />
            <ColorInput aria-label="Pick any color" value={color} onChange={(color) => applyColor(color.toUpperCase(), true)} />
          </label>
          {swatchesOpen && (
            <div className={`script-swatches${swatchesBelow ? " is-below" : ""}`} role="toolbar" aria-label="Colors">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={c.toLowerCase() === color.toLowerCase() ? "color-bar-swatch on" : "color-bar-swatch"}
                  style={{ background: c }}
                  title={c}
                  aria-label={c}
                  onClick={() => {
                    applyColor(c);
                    setSwatchesOpen(false);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
      <Menu
        trigger={<MenuIcon size={14} strokeWidth={1.75} />}
        triggerClassName="script-iconbtn"
        triggerLabel={onScript ? "More: copy, paste, order, link to shot" : "More: copy, paste, order"}
        entries={[
          { label: "Copy", shortcut: keysFor("copy"), onSelect: () => commands.copy() },
          { label: "Paste", shortcut: keysFor("paste"), disabled: !canPaste, hint: canPaste ? undefined : "Copy something first", onSelect: () => commands.paste() },
          { kind: "separator" },
          ...arrangeLists(markIds.length).map(({ label, items }): MenuEntry => ({ kind: "sub", label, entries: items })),
          ...(own.length ? [{ kind: "separator" as const }, ...own] : []),
          ...(onScript ? [{ kind: "separator" as const }, { kind: "sub" as const, label: "Link to shot", entries }] : []),
        ]}
      />
      <button type="button" className="script-iconbtn" title="Duplicate" onClick={() => commands.duplicateSelection()}>
        <Copy size={14} strokeWidth={1.75} />
      </button>
      {!several && mark?.kind === "shape" && mark.shape === "wall" && !mark.locked && (
        <button type="button" className="script-iconbtn" title="Add a corner where you clicked, then push either part out" aria-label="Add a corner" onClick={() => commands.addCorner(mark.id)}>
          <CornerUpRight size={14} strokeWidth={1.75} />
        </button>
      )}
      {isLine && (
        <button type="button" className="script-iconbtn" title={pointCount < 3 ? "Rejoin (needs a line with a bend)" : "Rejoin: remove the middle corner"} disabled={pointCount < 3} onClick={() => commands.rejoinSelection()}>
          <Merge size={14} strokeWidth={1.75} />
        </button>
      )}
      {isLine && (
        <button type="button" className="script-iconbtn" title="Split" onClick={() => commands.splitSelection()}>
          <Scissors size={14} strokeWidth={1.75} />
        </button>
      )}
      <button
        type="button"
        className={`script-iconbtn${allLocked ? " on" : ""}`}
        title={allLocked ? withKey("Locked in place", "lock", (k) => `(${k} to unlock)`) : withKey(several ? "Lock all in place" : "Lock in place", "lock")}
        aria-pressed={allLocked}
        onClick={() => commands.toggleLockSelection()}
      >
        <Pin size={14} strokeWidth={1.75} fill={allLocked ? "currentColor" : "none"} />
      </button>
      <button type="button" className="script-iconbtn" title="Delete" onClick={() => commands.deleteSelection()}>
        <Trash2 size={14} strokeWidth={1.75} />
      </button>
      {narrow && (
        <button type="button" className="script-iconbtn" title="Properties" aria-label="Show Properties" onClick={() => useSessionStore.getState().setCompactPanel("properties")}>
          <SlidersHorizontal size={14} strokeWidth={1.75} />
        </button>
      )}
      <button type="button" className="script-iconbtn" title="Close" onClick={() => commands.deselect()}>
        <X size={14} strokeWidth={1.75} />
      </button>
    </div>
  );
}
