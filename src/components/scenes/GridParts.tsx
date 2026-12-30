/* Pieces the tables on the Table tab share: a cell, column widths, zoom, and the switch between them. */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Columns3, Minus, Plus, Square, SquareCheck } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { choiceEntries, choiceLabel } from "../../model/registry";
import { endTag, fullOrder, joined, moveColumn, splitTags, type CellValue, type TableColumn } from "../../model/shotTable";
import { suggestionsFor, type SuggestionField } from "../../model/suggestions";
import { listsForNew } from "../../model/profiles";
import { TABLE_ZOOM_MAX, TABLE_ZOOM_MIN, usePrefsStore } from "../../stores/prefsStore";
import { fieldOn } from "../../model/shotFields";
import { shownTable } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore, type TableOf } from "../../stores/sessionStore";
import { ChoiceIcon } from "../ChoiceIcon";
import type { ContextMenuItem } from "../ContextMenu";
import { TagInput } from "../properties/ListFields";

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
  onClick: (e: React.MouseEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onEditText: (text: string) => void;
  onEditKey: (e: KeyboardEvent<HTMLElement>) => void;
  onEditBlur: () => void;
};

export function GridCell<Row>({ id, column, value, pinned, span, active, editing, children, onClick, onDoubleClick, onContextMenu, onEditText, onEditKey, onEditBlur }: GridCellProps<Row>) {
  const className = [pinned ? "pin" : "", editing !== null && column.tags ? "has-tags" : "", active ? "active" : "", value.inherited ? "inherited" : "", column.readOnly ? "readonly" : ""].filter(Boolean).join(" ");
  const chips = value.chips && value.chips.length > 0 && !value.inherited ? value.chips : null;
  return (
    <td
      className={className}
      colSpan={span}
      data-cell={id}
      title={value.planned !== undefined ? `Planned: ${value.planned || "nothing"}` : value.inherited && value.text && value.from ? `${value.text} · from ${value.from}` : undefined}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {editing !== null && column.tags ? (
        <TagCell field={column.tags} label={column.label} text={editing} onText={onEditText} onKey={onEditKey} onBlur={onEditBlur} />
      ) : editing !== null ? (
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
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <>
          {value.planned !== undefined && <span className="table-filmed" role="img" aria-label="As filmed" />}
          {children ??
            chips?.map((chip, i) => (
              <span key={i} className="table-chip-value">
                {chip}
              </span>
            )) ??
            value.text}
        </>
      )}
    </td>
  );
}

type TagCellProps = {
  field: SuggestionField | "tags";
  label: string;
  /** Tags that are done each end in a semicolon. After the last is what was typed to open the cell. */
  text: string;
  onText: (text: string) => void;
  onKey: (e: KeyboardEvent<HTMLElement>) => void;
  onBlur: () => void;
};

/** The box of tags from Properties, over a cell. */
function TagCell({ field, label, text, onText, onKey, onBlur }: TagCellProps) {
  const project = useProjectStore((s) => s.project);
  const myDefaults = usePrefsStore(listsForNew);
  const done = text.slice(0, text.lastIndexOf(";") + 1);
  const { lists } = project.settings;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // What was typed is in the box now, and counts once it is a tag.
    onText(done);
    // The box is wider than most cells, so one at the edge is brought into view.
    box.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={box} className="table-tags" onKeyDown={onKey} onBlur={onBlur} onPointerDown={(e) => e.stopPropagation()} onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()} onClick={(e) => e.stopPropagation()}>
      <TagInput
        values={splitTags(done)}
        label={label}
        placeholder=""
        typed={text.slice(done.length).trim()}
        suggestions={field === "tags" ? choiceEntries("tags", lists).map(({ key }) => choiceLabel("tags", key, lists)) : suggestionsFor(project, field, myDefaults)}
        onChange={(tags) => onText(endTag(joined(tags)))}
      />
    </div>
  );
}

/** The icon of a status or priority, with its name beside it or on hover. */
export function ChoiceMark({ field, value, label, named = true }: { field: "status" | "priority"; value: string; label: string; named?: boolean }) {
  return (
    <span className={`table-choice ${field}-${value}`} title={named ? undefined : label}>
      <ChoiceIcon field={field} value={value} label={label} size={12} strokeWidth={2} />
      {named && label}
    </span>
  );
}

/** What a checkbox column shows. Text that is neither yes nor no is shown as it is. */
export function CheckCell({ text }: { text: string }) {
  const checked = text === "Yes";
  const Icon = checked ? SquareCheck : Square;
  return text && !checked ? text : <Icon className={checked ? "table-check is-on" : "table-check"} size={14} strokeWidth={1.75} role="img" aria-label={checked ? "Yes" : "No"} />;
}

type ColumnsMenuProps = {
  /** Those that can be hidden. */
  columns: { id: string; label: string }[];
  isShown: (id: string) => boolean;
  onShow: (id: string, shown: boolean) => void;
  /** How many the table has now. */
  count: number;
};

/** The button that picks which columns a table has. */
export function ColumnsMenu({ columns, isShown, onShow, count }: ColumnsMenuProps) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger className="tool-btn">
        <Columns3 size={14} strokeWidth={1.75} /> Columns · {count}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu" align="end" sideOffset={4}>
          {columns.map(({ id, label }) => (
            <Dropdown.CheckboxItem key={id} className="menu-item" checked={isShown(id)} onSelect={(e) => e.preventDefault()} onCheckedChange={(on) => onShow(id, on)}>
              <span className="menu-mark">{isShown(id) ? "✓" : ""}</span>
              <span className="menu-text">{label}</span>
            </Dropdown.CheckboxItem>
          ))}
          <Dropdown.Separator className="menu-separator" />
          <Dropdown.Item className="menu-item" onSelect={() => useSessionStore.getState().setSettingsOpen(true, "columns")}>
            <span className="menu-mark" />
            <span className="menu-text">Add or turn off columns…</span>
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

const NO_ORDER: string[] = [];

/** The order a table's columns were put in. Empty: the built-in one. */
export const useColumnOrder = (table: TableOf): string[] => usePrefsStore((s) => (table === "shots" ? s.tableColumnOrder : (s.columnOrders[table] ?? NO_ORDER)));

/**
 * The headings of a table: how wide each is and where, both changed by dragging.
 * The first stays first. `all` are the table's columns in order, and `shown` those not hidden.
 */
export function useColumnHeads<Column extends { id: string; width: number; count?: number }>(table: TableOf, all: Column[], shown: Column[]) {
  const order = useColumnOrder(table);
  const setOrder = (next: string[]) => usePrefsStore.getState().setTableColumnOrder(table, next);
  const { widths, widthOf, setWidth, handle } = useColumnWidths(table === "shots" ? undefined : (id) => `${table}:${id}`);
  // The heading being dragged, and where it would land.
  const [dragged, setDragged] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const isFirst = (c: Column) => c.id === all[0]?.id;

  const place = (id: string, target: string, after: boolean) => setOrder(moveColumn(fullOrder(all.slice(1).map((c) => c.id), order), id, target, after));
  const shift = (c: Column, by: -1 | 1) => () => place(c.id, shown[shown.indexOf(c) + by]!.id, by > 0);
  const end = () => {
    setDragged(null);
    setDropAt(null);
  };
  const sideOf = (e: DragEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return e.clientX > box.left + box.width / 2;
  };

  /** What makes a heading movable. */
  const headProps = (c: Column) => ({
    className: [isFirst(c) ? "pin" : "th-move", table !== "shots" && "th-plain", dragged === c.id && "th-dragging", dropAt?.id === c.id && dragged !== c.id && (dropAt.after ? "th-drop-after" : "th-drop-before")].filter(Boolean).join(" "),
    ...(!isFirst(c) && {
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/x-table-column", c.id);
        setDragged(c.id);
      },
      onDragEnd: end,
    }),
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!dragged) return;
      e.preventDefault();
      const after = isFirst(c) || sideOf(e);
      if (dropAt?.id !== c.id || dropAt.after !== after) setDropAt({ id: c.id, after });
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (!dragged) return;
      e.preventDefault();
      if (!isFirst(c)) place(dragged, c.id, sideOf(e));
      else if (shown[1]) place(dragged, shown[1].id, false);
      end();
    },
  });

  /** The same from the heading's menu, and ways back. */
  const headItems = (c: Column): ContextMenuItem[] => {
    const at = shown.indexOf(c);
    const wide = all.filter((one) => widths(one) !== undefined);
    return [
      { label: "Normal width", disabled: widths(c) === undefined, onSelect: () => setWidth(c, null) },
      { label: "Reset all column widths", disabled: wide.length === 0, onSelect: () => wide.forEach((one) => setWidth(one, null)) },
      "separator",
      { label: "Move left", disabled: at <= 1, onSelect: shift(c, -1) },
      { label: "Move right", disabled: at < 1 || at >= shown.length - 1, onSelect: shift(c, 1) },
      { label: "Reset column order", disabled: order.length === 0, onSelect: () => setOrder([]) },
    ];
  };
  return { widthOf, handle, headProps, headItems };
}

/** Column widths, kept by `keyOf` the column, and the handle that drags one. */
export function useColumnWidths(keyOf: (id: string) => string = (id) => id) {
  const saved = usePrefsStore((s) => s.tableColumnWidths);
  /** What was set, or undefined. */
  const widths = (c: { id: string }): number | undefined => saved[keyOf(c.id)];
  const zoom = usePrefsStore((s) => s.tableZoom);
  /** One with several parts keeps the width of a part, so it grows when there are more. */
  type Column = { id: string; width: number; count?: number };
  const widthOf = (c: Column) => (widths(c) ?? c.width) * (c.count ?? 1);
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
