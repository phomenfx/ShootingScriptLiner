/* Pieces the tables on the Table view tab share: a cell, column widths, zoom, and the switch between them. */
import { ArrowDown, Check, Circle, Minus, Plus, RotateCcw, Star, X } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import type { CellValue, TableColumn } from "../../model/shotTable";
import { TABLE_ZOOM_MAX, TABLE_ZOOM_MIN, usePrefsStore } from "../../stores/prefsStore";
import { fieldOn } from "../../model/shotFields";
import { shownTable } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore, type TableOf } from "../../stores/sessionStore";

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
  /** One with several parts keeps the width of a part, so it grows when there are more. */
  type Column = { id: string; width: number; count?: number };
  const widthOf = (c: Column) => (widths[keyOf(c.id)] ?? c.width) * (c.count ?? 1);
  const setWidth = (c: Column, width: number | null) => usePrefsStore.getState().setTableColumnWidth(keyOf(c.id), width && width / (c.count ?? 1));

  /** Dragging a header's right edge sets that column's width; a double-click puts it back. */
  const startResize = (e: React.PointerEvent<HTMLElement>, c: Column) => {
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const startX = e.clientX;
    const start = widthOf(c);
    const onMove = (ev: PointerEvent) => setWidth(c, Math.max(2 * (c.count ?? 1), Math.round((start + (ev.clientX - startX) / (rem * zoom)) * 8) / 8));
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

const TABLES: { value: TableOf; label: string }[] = [
  { value: "shots", label: "Shots" },
  { value: "setups", label: "Setups" },
  { value: "schedule", label: "Schedule" },
];

/** What the table lists: shots, setups or shooting days. */
export function TableSwitch() {
  const setupsOn = useProjectStore((s) => fieldOn(s.project, "setup"));
  const chosen = useSessionStore((s) => s.tableOf);
  const tableOf = useProjectStore((s) => shownTable(s.project, chosen));
  const setTableOf = useSessionStore((s) => s.setTableOf);
  return (
    <div className="table-of" role="group" aria-label="Table of">
      {TABLES.filter(({ value }) => value !== "setups" || setupsOn).map(({ value, label }) => (
        <button key={value} type="button" className={tableOf === value ? "on" : undefined} aria-pressed={tableOf === value} onClick={() => setTableOf(value)}>
          {label}
        </button>
      ))}
    </div>
  );
}
