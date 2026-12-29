import { useRef } from "react";
import {
  MAX_PANEL_WIDTH_PX,
  draggedSizePx,
  type PanelSide,
} from "../../lib/panelLayout";

type PanelResizerProps = {
  label: string;
  side: PanelSide;
  /** Or its height, over or under the others. */
  widthPx: number;
  min: number;
  max?: number;
  onResize: (widthPx: number) => void;
  onReset: () => void;
};

const KEY_STEP_PX = 16;

/** The inner edge of a side panel, or of the takes: drag to resize, double-click to reset, arrow keys to nudge. */
export function PanelResizer({ label, side, widthPx, min, max = MAX_PANEL_WIDTH_PX, onResize, onReset }: PanelResizerProps) {
  const drag = useRef<{ start: number; startPx: number } | null>(null);
  const lastClickAt = useRef(0);
  const isRow = side === "top" || side === "bottom";
  const along = (e: React.PointerEvent) => (isRow ? e.clientY : e.clientX);

  const end = (e: React.PointerEvent<HTMLDivElement>) => {
    const dragging = drag.current;
    const moved = dragging !== null && Math.abs(along(e) - dragging.start) > 4;
    const now = e.timeStamp;
    if (!moved && now - lastClickAt.current < 400) {
      lastClickAt.current = 0;
      onReset();
    } else if (!moved) {
      lastClickAt.current = now;
    } else {
      lastClickAt.current = 0;
    }
    if (!drag.current) return;
    drag.current = null;
    document.body.classList.remove("panel-resizing", "panel-resizing-rows");
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      className={isRow ? "panel-resizer is-row" : "panel-resizer"}
      role="separator"
      tabIndex={0}
      aria-orientation={isRow ? "horizontal" : "vertical"}
      aria-label={`Resize ${label}`}
      aria-valuenow={widthPx}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to resize. Double-click to reset."
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        drag.current = { start: along(e), startPx: widthPx };
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.classList.add("panel-resizing");
        if (isRow) document.body.classList.add("panel-resizing-rows");
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        onResize(draggedSizePx(side, drag.current.startPx, drag.current.start, along(e)));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const [back, on] = isRow ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
        if (e.key !== back && e.key !== on) return;
        e.preventDefault();
        onResize(draggedSizePx(side, widthPx, 0, e.key === on ? KEY_STEP_PX : -KEY_STEP_PX));
      }}
    />
  );
}
