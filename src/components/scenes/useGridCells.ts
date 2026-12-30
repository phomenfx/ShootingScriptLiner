/*
 * Cells of a table that edit in place: the active cell, typing over it, the
 * arrow keys, copying one cell and pasting a block from a spreadsheet. The
 * shot list, the setups table and the schedule use it.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Edit } from "../../model/edits";
import { endTag, joined, parseCellBlock, splitTags, type TableColumn } from "../../model/shotTable";
import { rememberingTags } from "../../model/suggestions";
import type { Project, Scene } from "../../model/types";
import { usePrefsStore } from "../../stores/prefsStore";

export type Cell = { rowId: string; columnId: string };

type GridOptions<Row> = {
  project: Project;
  /** Rows and columns as shown. */
  rowIds: string[];
  columns: TableColumn<Row>[];
  find: (id: string) => { scene: Scene; row: Row } | undefined;
  /** Selects a row in the app. */
  select: (id: string) => void;
  /** Applies an edit as one undo step. */
  step: (edit: Edit) => void;
  paste: (block: string[][], at: Cell) => Edit;
  /** Rows that only show things, where nothing is typed. */
  fixed?: (row: Row) => boolean;
  /** What a click, Enter or a double-click does in a column that steps through choices. */
  cycle?: (row: Row, column: TableColumn<Row>) => void;
  /** Opens a menu under a cell in place of typing. False when that cell has none. */
  openMenu?: (cell: Cell, x: number, y: number) => boolean;
  /** The column whose cell takes up a place, in rows where one cell spans several. */
  spannedBy?: (cell: Cell) => string;
};

export function useGridCells<Row>({ project, rowIds, columns, find, select, step, paste, fixed, cycle, openMenu, spannedBy = (cell) => cell.columnId }: GridOptions<Row>) {
  const [active, setActive] = useState<Cell | null>(null);
  const [editing, setEditing] = useState<{ cell: Cell; text: string } | null>(null);
  /** The text being typed, at once. Null once a cell is committed or put back, as leaving its box asks to commit it again. */
  const typing = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const zoom = usePrefsStore((s) => s.tableZoom);

  // Ctrl+scroll zooms the table instead of the page.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const z = usePrefsStore.getState().tableZoom;
      usePrefsStore.getState().setTableZoom(z + (e.deltaY < 0 ? 0.1 : -0.1));
    };
    grid.addEventListener("wheel", onWheel, { passive: false });
    return () => grid.removeEventListener("wheel", onWheel);
  }, []);

  const columnOf = (id: string) => columns.find((c) => c.id === id);
  const cellOf = (cell: Cell) => gridRef.current?.querySelector(`[data-cell="${cell.rowId}:${cell.columnId}"]`);
  const remembering = (edit: Edit) => rememberingTags(edit, usePrefsStore.getState().suggestionDefaults);
  const canClear = (column: TableColumn<Row>) => !!column.write && !column.readOnly && (!column.cycles || column.cycles === "check");

  const activate = (cell: Cell) => {
    setActive(cell);
    select(cell.rowId);
    gridRef.current?.focus({ preventScroll: true });
  };

  const commit = () => {
    if (!editing || typing.current === null) return;
    const column = columnOf(editing.cell.columnId);
    const found = find(editing.cell.rowId);
    const text = column?.tags ? joined(splitTags(typing.current)) : typing.current;
    typing.current = null;
    setEditing(null);
    if (!column?.write || !found) return;
    if (column.read(project, found.scene, found.row).text === text) return;
    step(remembering(column.write(project, found.row, text)));
  };

  /** Starts typing in a cell, over what's there when `text` is given. */
  const startEdit = (cell: Cell, text?: string) => {
    const column = columnOf(cell.columnId);
    const found = find(cell.rowId);
    if (!column || !found) return;
    const box = text === undefined ? cellOf(cell)?.getBoundingClientRect() : undefined;
    if (box && openMenu?.(cell, box.left, box.bottom)) return;
    if (column.readOnly || column.cycles || fixed?.(found.row)) return;
    const value = column.read(project, found.scene, found.row);
    // Inherited values start empty, so typing makes the row's own value.
    type(cell, text ?? (value.inherited ? "" : column.tags ? endTag(value.text) : value.text));
  };
  const type = (cell: Cell, text: string) => {
    typing.current = text;
    setEditing({ cell, text });
  };

  const move = (dRow: number, dCol: number) => {
    if (!active || rowIds.length === 0) return;
    const r = Math.max(0, Math.min(rowIds.length - 1, rowIds.indexOf(active.rowId) + dRow));
    const at = (c: number): Cell => ({ rowId: rowIds[r]!, columnId: spannedBy({ rowId: rowIds[r]!, columnId: columns[c]!.id }) });
    let c = Math.max(0, Math.min(columns.length - 1, columns.findIndex((col) => col.id === active.columnId) + dCol));
    while (dCol && at(c).columnId === active.columnId && columns[c + dCol]) c += dCol;
    const cell = at(c);
    activate(cell);
    cellOf(cell)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing || !active) return;
    // The table handles its own keys; app shortcuts (Delete shot, paste shot) wait.
    const own = () => {
      e.stopPropagation();
      e.preventDefault();
    };
    if ((e.ctrlKey || e.metaKey) && ["=", "+", "-", "0"].includes(e.key)) {
      own();
      usePrefsStore.getState().setTableZoom(e.key === "0" ? 1 : zoom + (e.key === "-" ? -0.1 : 0.1));
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      // Let the browser fire copy and paste on the table, not the app's shot copy.
      if (["c", "v", "x"].includes(e.key.toLowerCase())) e.stopPropagation();
      return;
    }
    const keys: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (keys[e.key]) {
      own();
      move(...keys[e.key]!);
    } else if (e.key === "Tab") {
      own();
      move(0, e.shiftKey ? -1 : 1);
    } else if (e.key === "Enter" || e.key === "F2") {
      own();
      const column = columnOf(active.columnId);
      const found = find(active.rowId);
      if (cycle && column?.cycles && found) cycle(found.row, column);
      else startEdit(active);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      own();
      const column = columnOf(active.columnId);
      const found = find(active.rowId);
      if (column && canClear(column) && found) step(column.write!(project, found.row, ""));
    } else if (e.key === "Escape") {
      own();
      setActive(null);
    } else if (e.key.length === 1 && !e.altKey) {
      own();
      startEdit(active, e.key);
    }
  };

  const onEditKey = (e: KeyboardEvent<HTMLElement>) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
      move(1, 0);
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit();
      move(0, e.shiftKey ? -1 : 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      typing.current = null;
      setEditing(null);
      gridRef.current?.focus({ preventScroll: true });
    }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !active) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    step(remembering(paste(parseCellBlock(text), active)));
  };

  const onCopy = (e: React.ClipboardEvent) => {
    if (editing || !active) return;
    const column = columnOf(active.columnId);
    const found = find(active.rowId);
    if (!column || !found) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", column.read(project, found.scene, found.row).text);
  };

  return {
    gridRef,
    active,
    setActive,
    activate,
    startEdit,
    canClear,
    /** For the scrolling box. */
    gridProps: { ref: gridRef, role: "grid", tabIndex: 0, onKeyDown, onPaste, onCopy } as const,
    /** For one cell. */
    cellProps: (cell: Cell) => ({
      active: active?.rowId === cell.rowId && active.columnId === cell.columnId,
      editing: editing?.cell.rowId === cell.rowId && editing.cell.columnId === cell.columnId ? editing.text : null,
      // A box that closes hands back what was in it, once more. That is no longer wanted.
      onEditText: (text: string) => {
        if (typing.current !== null) type(cell, text);
      },
      onEditKey,
      onEditBlur: commit,
    }),
  };
}
