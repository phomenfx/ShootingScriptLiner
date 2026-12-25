/*
 * Rulers along the top and left of the script, measuring the active page. When
 * the active page is scrolled out of the middle, the page there is measured.
 * Dragging out of one drops a guide line on the page under the pointer.
 */
import { useEffect, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { newId } from "../../lib/ids";
import { pageSizeLabel, RULER_UNITS, rulerTicks } from "../../lib/ruler";
import * as edits from "../../model/edits";
import { usePrefsStore } from "../../stores/prefsStore";
import { openContextMenu } from "../ContextMenu";
import { Menu, type MenuEntry } from "../topbar/Menu";
import { findSheet } from "../../model/sheets";
import { applyDrawing, drawing, useDrawing, useSheetRef } from "../../stores/drawing";
import { breakUndoGroup } from "../../stores/projectStore";

/** Width of a ruler; the stage in pdf.css leaves this much room. */
const RULER_PX = 18;

const TICK_FROM = { number: 4, half: 9, quarter: 12, small: 14 };

type Place = { page: number; left: number; top: number; width: number; height: number };

const pageSize = (page: number) => drawing().script?.pages[page - 1];

export function Rulers({ stageRef, page }: { stageRef: RefObject<HTMLElement | null>; page: number }) {
  const unit = usePrefsStore((s) => s.rulerUnit);
  const setUnit = usePrefsStore((s) => s.setRulerUnit);
  const [place, setPlace] = useState<Place | null>(null);
  const project = useDrawing();
  // On a plan drawn to scale they measure what it stands for.
  const scale = findSheet(project, useSheetRef())?.scale;
  const measure = scale ?? unit;
  const size = place ? project.script?.pages[place.page - 1] : undefined;
  const [drag, setDrag] = useState<{ axis: "x" | "y"; at: number } | null>(null);

  // Follows the active page as it scrolls, zooms and changes. Not a layout effect: the stage around the rulers is not there yet then.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const measure = () => {
      const frame = stage.getBoundingClientRect();
      const middle = (frame.top + frame.bottom) / 2;
      const sheets = [...stage.querySelectorAll<HTMLElement>(".pdf-page-stack")].map((el) => ({ page: Number(el.dataset.page), rect: el.getBoundingClientRect() }));
      const away = ({ rect }: { rect: DOMRect }) => Math.max(rect.top - middle, middle - rect.bottom, 0);
      const active = sheets.find((s) => s.page === page);
      const near = active && active.rect.bottom > frame.top && active.rect.top < frame.bottom && (away(active) === 0 || sheets.every((s) => away(s) > 0)) ? active : sheets.sort((a, b) => away(a) - away(b))[0];
      const sheet = near?.rect;
      const next = near && sheet && sheet.width > 0 ? { page: near.page, left: sheet.left - frame.left, top: sheet.top - frame.top, width: sheet.width, height: sheet.height } : null;
      setPlace((now) => (now && next && now.page === next.page && now.left === next.left && now.top === next.top && now.width === next.width && now.height === next.height ? now : next));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(stage);
    const pages = new MutationObserver(measure);
    pages.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    stage.addEventListener("scroll", measure, true);
    return () => {
      sizes.disconnect();
      pages.disconnect();
      stage.removeEventListener("scroll", measure, true);
    };
  }, [stageRef, page]);

  const offset = (e: ReactPointerEvent, axis: "x" | "y") => {
    const frame = stageRef.current!.getBoundingClientRect();
    return axis === "x" ? e.clientX - frame.left : e.clientY - frame.top;
  };

  const drop = (e: ReactPointerEvent, axis: "x" | "y") => {
    const sheet = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest<HTMLElement>(".pdf-page-stack")).find(Boolean);
    const on = Number(sheet?.dataset.page);
    const paper = pageSize(on);
    if (!sheet || !paper) return; // Let go beside the page: nothing is added.
    const rect = sheet.getBoundingClientRect();
    const at = axis === "x" ? ((e.clientX - rect.left) / rect.width) * paper.widthPt : ((e.clientY - rect.top) / rect.height) * paper.heightPt;
    breakUndoGroup();
    applyDrawing(edits.putGuide({ id: newId(), axis, at, page: on }));
    breakUndoGroup();
  };

  const handlers = (axis: "x" | "y") => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ axis, at: offset(e, axis) });
    },
    onPointerMove: (e: ReactPointerEvent) => drag && setDrag({ axis, at: offset(e, axis) }),
    onPointerUp: (e: ReactPointerEvent) => {
      if (!drag) return;
      setDrag(null);
      drop(e, axis);
    },
    onPointerCancel: () => setDrag(null),
    onContextMenu: (e: ReactMouseEvent) =>
      scale
        ? e.preventDefault()
        : openContextMenu(e, RULER_UNITS.filter((u) => u.value !== unit).map((u) => ({ label: `Measure in ${u.label.toLowerCase()}`, onSelect: () => setUnit(u.value) }))),
  });

  const across = place && size ? rulerTicks(size.widthPt, place.width / size.widthPt, measure) : [];
  const down = place && size ? rulerTicks(size.heightPt, place.height / size.heightPt, measure) : [];

  const units: MenuEntry[] = [
    ...(size ? [{ kind: "label" as const, label: `This page: ${pageSizeLabel(size.widthPt, size.heightPt, measure)}` }] : []),
    ...(scale ? [] : RULER_UNITS).map((u): MenuEntry => ({ kind: "radio", label: u.label, checked: u.value === unit, onSelect: () => setUnit(u.value) })),
  ];

  return (
    <>
      <div className="ruler ruler-top" title="Drag down for a guide line" {...handlers("y")}>
        <svg width="100%" height={RULER_PX}>
          {place && <rect className="ruler-paper" x={place.left - RULER_PX} y={0} width={place.width} height={RULER_PX} />}
          {across.map((t, i) => {
            const x = place!.left - RULER_PX + t.px;
            return (
              <g key={i}>
                <line x1={x} x2={x} y1={TICK_FROM[t.size]} y2={RULER_PX} />
                {t.label && <text x={x + 3} y={10}>{t.label}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="ruler ruler-left" title="Drag right for a guide line" {...handlers("x")}>
        <svg width={RULER_PX} height="100%">
          {place && <rect className="ruler-paper" x={0} y={place.top - RULER_PX} width={RULER_PX} height={place.height} />}
          {down.map((t, i) => {
            const y = place!.top - RULER_PX + t.px;
            return (
              <g key={i}>
                <line y1={y} y2={y} x1={TICK_FROM[t.size]} x2={RULER_PX} />
                {t.label && <text transform={`translate(10, ${y - 3}) rotate(-90)`}>{t.label}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      <Menu trigger={scale?.unit ?? unit} triggerClassName="ruler-corner" triggerLabel="Ruler unit" entries={units} />
      {drag && <div className={`ruler-drag ruler-drag-${drag.axis}`} style={drag.axis === "x" ? { left: drag.at } : { top: drag.at }} />}
    </>
  );
}
