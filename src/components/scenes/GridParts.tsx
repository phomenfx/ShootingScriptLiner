/* Pieces the shot list and the setups table share: a cell, column widths, zoom, and the switch between the two. */
import { ArrowDown, Check, Circle, Minus, Plus, RotateCcw, Star, X } from "lucide-react";
import { useEffect, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { CellValue, TableColumn } from "../../model/shotTable";
import { TABLE_ZOOM_MAX, TABLE_ZOOM_MIN, usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";

type GridCellProps<Row> = {
  /** The row and column, for finding the cell on the page. */
  id: string;
  column: TableColumn<Row>;
  value: CellValue;
  pinned: boolean;
  /** How many columns it takes up. */
  span?: number;
  active: boolean;
  /** The text being typed, or null. */
  editing: string | null;
  /** Drawn in place of the text or tags. */
  children?: ReactNode;
  onClick: () => void;
  onDoubleClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onEditText: (text: string) => void;
  onEditKey: (e: KeyboardEvent<HTMLInputElement>) => void;
  onEditBlur: () => void;
};

export function GridCell<Row>({ id, column, value, pinned, span, active, editing, children, onClick, onDoubleClick, onContextMenu, onEditText, onEditKey, onEditBlur }: GridCellProps<Row>) {
  const className = [pinned ? "pin" : "", active ? "active" : "", value.inherited ? "inherited" : "", column.readOnly ? "readonly" : ""].filter(Boolean).join(" ");
  const chips = value.chips && value.chips.length > 0 && !value.inherited ? value.chips : null;
  return (
    <td
      className={className}
      colSpan={span}
      data-cell={id}
      title={value.inherited && value.text && value.from ? `${value.text} · from ${value.from}` : undefined}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {editing !== null ? (
        <input
          className="table-editor"
          autoFocus
          value={editing}
          aria-label={column.label}
          onChange={(e) => onEditText(e.target.value)}
          onKeyDown={onEditKey}
          onBlur={onEditBlur}
          // Dragging over the text selects it, and doesn't drag the row.
          onPointerDown={(e) => e.stopPropagation()}
        />
      ) : (
        (children ??
        chips?.map((chip, i) => (
          <span key={i} className="table-chip-value">
            {chip}
          </span>
        )) ??
        value.text)
      )}
    </td>
  );
}

const CHOICE_ICONS: Record<string, typeof Check> = { shot: Check, pickup: RotateCcw, cut: X, must: Star, low: ArrowDown };

/** The icon of a status or priority, with its name beside it or on hover. */
export function ChoiceMark({ field, value, title, children }: { field: "status" | "priority"; value: string; title?: string; children?: ReactNode }) {
  const Icon = CHOICE_ICONS[value] ?? (field === "status" ? Circle : Star);
  return (
    <span className={`table-choice ${field}-${value}`} title={title}>
      <Icon size={12} strokeWidth={2} />
      {children}
    </span>
  );
}

/** Column widths, kept by `keyOf` the column, and the handle that drags one. */
export function useColumnWidths(keyOf: (id: string) => string = (id) => id) {
  const widths = usePrefsStore((s) => s.tableColumnWidths);
  const zoom = usePrefsStore((s) => s.tableZoom);
  type Column = { id: string; width: number };
  const widthOf = (c: Column) => widths[keyOf(c.id)] ?? c.width;
  const setWidth = (c: Column, width: number | null) => usePrefsStore.getState().setTableColumnWidth(keyOf(c.id), width);

  /** Dragging a header's right edge sets that column's width; a double-click puts it back. */
  const startResize = (e: React.PointerEvent<HTMLElement>, c: Column) => {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const startX = e.clientX;
    const start = widthOf(c);
    const onMove = (ev: PointerEvent) => setWidth(c, Math.max(2, Math.round((start + (ev.clientX - startX) / (rem * zoom)) * 8) / 8));
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };
  const handle = (c: Column) => (
    <span
      className="th-resize"
      title="Drag to resize · double-click for the normal width"
      draggable={false}
      onPointerDown={(e) => startResize(e, c)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        setWidth(c, null);
      }}
    />
  );
  return { widths, widthOf, setWidth, handle };
}

/** Whether the box of a table has less room than its columns take. It is measured while `shown`. */
export function useIsTight(box: RefObject<HTMLElement | null>, rem: number, shown: boolean): boolean {
  const zoom = usePrefsStore((s) => s.tableZoom);
  const [room, setRoom] = useState(Infinity);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setRoom(el.clientWidth / (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [box, shown]);
  return room < rem * zoom;
}

export function TableZoom() {
  const zoom = usePrefsStore((s) => s.tableZoom);
  const setZoom = usePrefsStore((s) => s.setTableZoom);
  return (
    <span className="table-zoom">
      <button type="button" className="table-zoom-btn" aria-label="Zoom out" title="Zoom out (Ctrl+scroll)" disabled={zoom <= TABLE_ZOOM_MIN} onClick={() => setZoom(zoom - 0.1)}>
        <Minus size={12} strokeWidth={2} />
      </button>
      <button type="button" className="table-zoom-value" title="Reset zoom to 100%" onClick={() => setZoom(1)}>
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="table-zoom-btn" aria-label="Zoom in" title="Zoom in (Ctrl+scroll)" disabled={zoom >= TABLE_ZOOM_MAX} onClick={() => setZoom(zoom + 0.1)}>
        <Plus size={12} strokeWidth={2} />
      </button>
    </span>
  );
}

/** Shots or setups: what the table lists. */
export function TableSwitch() {
  const tableOf = useSessionStore((s) => s.tableOf);
  const setTableOf = useSessionStore((s) => s.setTableOf);
  return (
    <div className="table-of" role="group" aria-label="Table of">
      {(["shots", "setups"] as const).map((of) => (
        <button key={of} type="button" className={tableOf === of ? "on" : undefined} aria-pressed={tableOf === of} onClick={() => setTableOf(of)}>
          {of === "shots" ? "Shots" : "Setups"}
        </button>
      ))}
    </div>
  );
}
