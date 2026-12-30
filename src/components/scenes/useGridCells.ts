/*
 * Cells of a table that edit in place: the active cell, typing over it, the
 * arrow keys, copying one cell and pasting a block from a spreadsheet. What is
 * done in one of several picked rows is done in all of them. The shot list, the
 * setups table, the schedule and the takes use it.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { PickKeys } from "../../lib/picking";
import type { Edit } from "../../model/edits";
import { endTag, joined, parseCellBlock, pasteRows, splitTags, type TableColumn } from "../../model/shotTable";
import { rememberingTags } from "../../model/suggestions";
import type { Project, Scene } from "../../model/types";
import { listsForNew } from "../../model/profiles";
import { usePrefsStore } from "../../stores/prefsStore";

export type Cell = { rowId: string; columnId: string };

type GridOptions<Row> = {
  project: Project;
  /** Rows and columns as shown. */
  rowIds: string[];
  columns: TableColumn<Row>[];
  /** The row with an id, in the project as it is given: a row can change while several are edited. */
  find: (project: Project, id: string) => { scene: Scene; row: Row } | undefined;
  /** Selects a row in the app, or several with Shift or Ctrl held. One of several picked rows leaves them picked, unless `alone`. */
  select: (id: string, keys?: PickKeys, alone?: boolean) => void;
  /** Whether a row is one of several that are picked. */
  isPicked?: (id: string) => boolean;
  /** The rows an edit in this one goes to: itself, or the picked ones with it. */
  picked?: (id: string) => string[];
  /** Applies an edit as one undo step. */
  step: (edit: Edit) => void;
  /** Rows that only show things, where nothing is typed. */
  fixed?: (row: Row) => boolean;
  /** What a click, Enter or a double-click does in a column that steps through choices. */
  cycle?: (row: Row, column: TableColumn<Row>) => void;
  /** Opens a menu under a cell in place of typing. False when that cell has none. */
  openMenu?: (cell: Cell, x: number, y: number) => boolean;
  /** The column whose cell takes up a place, in rows where one cell spans several. */
  spannedBy?: (cell: Cell) => string;
};

export function useGridCells<Row>({ project, rowIds, columns, find, select, isPicked = () => false, picked = (id) => [id], step, fixed, cycle, openMenu, spannedBy = (cell) => cell.columnId }: GridOptions<Row>) {
  const [active, setActive] = useState<Cell | null>(null);
  const [editing, setEditing] = useState<{ cell: Cell; text: string } | null>(null);
  /** Something was typed since the cell was opened. Until then, leaving it changes nothing. */
  const typed = useRef(false);
  /** The text being typed, at once. Null once a cell is committed or put back, as leaving its box asks to commit it again. */
  const typing = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const zoom = usePrefsStore((s) => s.tableZoom);

  // Fades the right edge while more columns are past it. The scrollbars stay as they are.
  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const look = () => {
      grid.toggleAttribute("data-more", grid.scrollLeft + grid.clientWidth < grid.scrollWidth - 1);
      grid.style.setProperty("--bar-x", `${grid.offsetWidth - grid.clientWidth}px`);
      grid.style.setProperty("--bar-y", `${grid.offsetHeight - grid.clientHeight}px`);
    };
    look();
    grid.addEventListener("scroll", look, { passive: true });
    const sizes = new ResizeObserver(look);
    for (const part of [grid, ...grid.children]) sizes.observe(part);
    return () => {
      grid.removeEventListener("scroll", look);
      sizes.disconnect();
    };
  }, []);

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
  const remembering = (edit: Edit) => rememberingTags(edit, listsForNew(usePrefsStore.getState()));
  const canClear = (column: TableColumn<Row>) => !!column.write && !column.readOnly && (!column.cycles || column.cycles === "check");

  const activate = (cell: Cell, keys?: PickKeys) => {
    const others = isPicked(cell.rowId);
    // A row taken away again isn't the one to type in next.
    if (keys?.toggle && !keys.shift && others) setActive((now) => (now?.rowId === cell.rowId ? null : now));
    else setActive(cell);
    select(cell.rowId, keys);
    gridRef.current?.focus({ preventScroll: true });
  };

  /** Puts text in a cell of every row it goes to, as one step. */
  const write = ({ rowId, columnId }: Cell, text: string) => {
    const column = columnOf(columnId);
    if (!column?.write) return;
    const ids = picked(rowId);
    step(
      remembering((p) =>
        ids.reduce((next, id) => {
          const found = find(next, id);
          return found && !fixed?.(found.row) ? column.write!(next, found.row, text)(next) : next;
        }, p)
      )
    );
  };

  const commit = () => {
    if (!editing || typing.current === null) return;
    const { cell } = editing;
    const column = columnOf(cell.columnId);
    const found = find(project, cell.rowId);
    const text = column?.tags ? joined(splitTags(typing.current)) : typing.current;
    typing.current = null;
    setEditing(null);
    if (!column || !found || !typed.current) return;
    if (picked(cell.rowId).length === 1 && column.read(project, found.scene, found.row).text === text) return;
    write(cell, text);
  };

  /** Starts typing in a cell, over what's there when `text` is given. */
  const startEdit = (cell: Cell, text?: string) => {
    const column = columnOf(cell.columnId);
    const found = find(project, cell.rowId);
    if (!column || !found) return;
    const box = text === undefined ? cellOf(cell)?.getBoundingClientRect() : undefined;
    if (box && openMenu?.(cell, box.left, box.bottom)) return;
    if (column.readOnly || column.cycles || fixed?.(found.row)) return;
    const value = column.read(project, found.scene, found.row);
    typed.current = text !== undefined;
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
    } else if ((e.key === "Enter" && !e.altKey) || e.key === "F2") {
      own();
      const column = columnOf(active.columnId);
      const found = find(project, active.rowId);
      if (cycle && column?.cycles && found) cycle(found.row, column);
      else startEdit(active);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      own();
      const column = columnOf(active.columnId);
      if (column && canClear(column)) write(active, "");
    } else if (e.key === "Escape") {
      own();
      if (isPicked(active.rowId)) select(active.rowId, undefined, true);
      else setActive(null);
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
      // With several picked, the same ones stay in hand for the next column.
      if (editing && isPicked(editing.cell.rowId)) activate(editing.cell);
      else move(1, 0);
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

  /** One cell goes in every picked row, and a block goes down from where it is put. */
  const paste = (text: string, at: Cell) => {
    const block = parseCellBlock(text);
    if (block.length === 1 && block[0]!.length === 1 && !columnOf(at.columnId)?.readOnly) write(at, block[0]![0]!);
    else step(remembering(pasteRows(block, rowIds, columns, at, (p, id) => find(p, id)?.row)));
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (editing || !active) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    paste(text, active);
  };

  const onCopy = (e: React.ClipboardEvent) => {
    if (editing || !active) return;
    const column = columnOf(active.columnId);
    const found = find(project, active.rowId);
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
    write,
    paste,
    /** For the scrolling box. */
    gridProps: { ref: gridRef, role: "grid", tabIndex: 0, onKeyDown, onPaste, onCopy } as const,
    /** For one cell. */
    cellProps: (cell: Cell) => ({
      active: active?.rowId === cell.rowId && active.columnId === cell.columnId,
      editing: editing?.cell.rowId === cell.rowId && editing.cell.columnId === cell.columnId ? editing.text : null,
      // A box that closes hands back what was in it, once more. That is no longer wanted.
      onEditText: (text: string) => {
        if (typing.current === null) return;
        if (typing.current !== text) typed.current = true;
        type(cell, text);
      },
      onEditKey,
      onEditBlur: commit,
    }),
  };
}
