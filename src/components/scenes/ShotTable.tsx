/*
 * The shot list as a table: the Scenes panel widened over the script. Same
 * shots in the same order, under foldable scene rows. Cells edit in place and
 * take blocks pasted from a spreadsheet.
 */
import { sceneNumber } from "../../model/numbering";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, ChevronRight, Circle, Columns3, Plus, RotateCcw, Search, Square, SquareCheck, Star, Check, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as commands from "../../commands";
import { boardLinks } from "../boardMenus";
import { MenuRows, openContextMenu, openMenuAt, type ContextMenuItem } from "../ContextMenu";
import { createScene, createShot } from "../../model/defaults";
import * as edits from "../../model/edits";
import { formatEighths, sceneLength } from "../../model/pageLength";
import { isChecked } from "../../model/customFields";
import { nextPriority, nextStatus } from "../../model/shotList";
import { sceneMinutes, shotMinutes } from "../../model/setups";
import {
  allColumns,
  canFilter,
  cellValues,
  filterLabel,
  filterValues,
  formatMinutes,
  parseCellBlock,
  pasteBlock,
  groupByDate,
  moveColumn,
  orderColumns,
  projectColumns,
  sameFilter,
  sortShots,
  tableRows,
  type CellValue,
  type TableColumn,
  type TableFilter,
} from "../../model/shotTable";
import { formatExcelDate } from "../../lib/dateFormat";
import type { Scene, Shot } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import { GridCell, TableSwitch, TableZoom, useColumnWidths } from "./GridParts";
import { KeepPlace } from "./KeepPlace";
import { setupMenu } from "./setupMenu";
import { useGridCells, type Cell } from "./useGridCells";
import { keysFor, useShortcutKeys, withKey } from "../../hooks/useShortcutKeys";

const session = () => useSessionStore.getState();
/** One undo step. Putting a shot in a setup also says what that changed. */
const step = commands.applyLinking;

const STATUS_ICON: Record<string, typeof Check> = { shot: Check, pickup: RotateCcw, cut: X };
const PRIORITY_ICON: Record<string, typeof Check> = { must: Star, low: ArrowDown };

export function ShotTable() {
  useShortcutKeys(); // redraw when a key changes
  const project = useProjectStore((s) => s.project);
  const selection = useSessionStore((s) => s.selection);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const hidden = usePrefsStore((s) => s.hiddenTableColumns);
  const hiddenRows = useSessionStore((s) => s.hiddenTableRows);
  const setColumnHidden = usePrefsStore((s) => s.setTableColumnHidden);
  const search = useSessionStore((s) => s.tableSearch);
  const setSearch = useSessionStore((s) => s.setTableSearch);
  const savedFilters = useSessionStore((s) => s.tableFilters);
  const setFilters = useSessionStore((s) => s.setTableFilters);
  const sort = useSessionStore((s) => s.tableSort);
  const setSort = useSessionStore((s) => s.setTableSort);
  const order = usePrefsStore((s) => s.tableColumnOrder);
  // Which columns there are is up to the settings alone, so other edits keep the same ones.
  const ordered = useMemo(() => orderColumns(projectColumns(project), order), [order, project.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const columns = useMemo(() => ordered.filter((c) => c.id === "shot" || !hidden.includes(c.id)), [ordered, hidden]);
  // A filter or sort on a column that's turned off waits until the column is back.
  const filters = useMemo(() => savedFilters.filter((f) => ordered.some((c) => c.id === f.field)), [savedFilters, ordered]);
  const sortColumn = ordered.find((c) => c.id === sort?.field);
  const zoom = usePrefsStore((s) => s.tableZoom);
  const { widths, widthOf, setWidth, handle } = useColumnWidths();
  // Header being dragged, and where it would land.
  const [dragCol, setDragCol] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  const inOrder = useMemo(
    () =>
      tableRows(project, search, filters, columns)
        .filter((r) => !hiddenRows.includes(r.scene.id))
        .map((r) => ({ ...r, shots: r.shots.filter((shot) => !hiddenRows.includes(shot.id)) })),
    [project, search, filters, columns, hiddenRows]
  );
  const hiddenCount = hiddenRows.length + hidden.length;
  const groupBy = usePrefsStore((s) => s.tableGroupBy);
  // Sorting stays inside each scene or date; ungrouped, it covers every shot.
  const down = !!sort?.down;
  const rows = useMemo(
    () => (groupBy === "scene" && sortColumn ? inOrder.map((r) => ({ ...r, shots: sortShots(project, r.shots.map((shot) => ({ scene: r.scene, shot })), sortColumn, down).map((i) => i.shot) })) : inOrder),
    [groupBy, inOrder, project, sortColumn, down]
  );
  const dateGroups = useMemo(
    () => (groupBy === "date" ? groupByDate(inOrder).map((g) => ({ ...g, items: sortShots(project, g.items, sortColumn, down) })) : []),
    [groupBy, inOrder, project, sortColumn, down]
  );
  const flat = useMemo(
    () => (groupBy === "none" ? sortShots(project, inOrder.flatMap((r) => r.shots.map((shot) => ({ scene: r.scene, shot }))), sortColumn, down) : []),
    [groupBy, inOrder, project, sortColumn, down]
  );
  const [foldedDates, setFoldedDates] = useState<Record<string, boolean>>({});

  const searching = search.trim() !== "";
  // Shots in the order they show, for keyboard moves and pasting.
  const shownShots =
    groupBy === "date"
      ? dateGroups.flatMap((g) => (searching || !foldedDates[g.date] ? g.items.map((i) => i.shot) : []))
      : groupBy === "none"
        ? flat.map((i) => i.shot)
        : rows.flatMap((r) => (searching || !collapsed[r.scene.id] ? r.shots : []));
  const shownIds = shownShots.map((s) => s.id);
  // A selected line or note highlights its shot's row.
  const selectedMark = selection?.kind === "mark" ? edits.findMark(project, selection.ids[0]) : undefined;
  const selectedShotId = selection?.kind === "shot" ? selection.ids[0] : selectedMark ? edits.markShotId(selectedMark) : undefined;

  const shotOf = (id: string) => edits.findShot(project, id);
  const cycle = (shot: Shot, column: TableColumn) => {
    const field = column.cycles;
    if (field === "check") step(column.write!(project, shot, isChecked(shot.custom?.[column.id]) ? "" : "Yes"));
    else if (field)
      step(
        edits.updateShot(shot.id, (s) => ({
          ...s,
          [field]: field === "status" ? nextStatus(s.status, project.settings.lists) : nextPriority(s.priority, project.settings.lists),
        }))
      );
  };
  const { gridRef, active, setActive, activate, startEdit, canClear, gridProps, cellProps } = useGridCells<Shot>({
    project,
    rowIds: shownIds,
    columns,
    find: (id) => {
      const found = shotOf(id);
      return found ? { scene: found.scene, row: found.shot } : undefined;
    },
    select: (id) => {
      if (selection?.kind !== "shot" || selection.ids[0] !== id) session().select("shot", id);
    },
    step,
    paste: (block, at) => pasteBlock(block, shownIds, columns, { shotId: at.rowId, columnId: at.columnId }),
    cycle,
    openMenu: (cell, x, y) => {
      if (cell.columnId !== "setup") return false;
      openMenuAt(x, y, setupMenu(project, [cell.rowId]));
      return true;
    },
  });

  // Selecting a shot elsewhere moves the active cell to its row.
  useEffect(() => {
    if (selectedShotId && active?.rowId !== selectedShotId && shownIds.includes(selectedShotId)) {
      setActive({ rowId: selectedShotId, columnId: active?.columnId ?? "shot" });
    }
  }, [selectedShotId]); // eslint-disable-line react-hooks/exhaustive-deps

  const showAll = () => commands.showAllHidden();
  const hideColumn = (column: TableColumn) => column.id !== "shot" && usePrefsStore.getState().setTableColumnHidden(column.id, true);
  const SHOW_ALL: ContextMenuItem = { label: "Show everything hidden", shortcut: keysFor("showAll"), onSelect: showAll };

  const cellMenu = (e: React.MouseEvent, shot: Shot, column: TableColumn) => {
    const cell: Cell = { rowId: shot.id, columnId: column.id };
    activate(cell);
    const found = shotOf(shot.id);
    const value = found ? column.read(project, found.scene, found.shot).text : "";
    const values = found && canFilter(column) ? cellValues(column, project, found.scene, found.shot) : [];
    openContextMenu(e, [
      { label: "Copy cell", shortcut: "Ctrl+C", onSelect: () => void navigator.clipboard?.writeText(value) },
      {
        label: "Paste",
        shortcut: "Ctrl+V",
        disabled: !column.write || column.readOnly,
        onSelect: () =>
          void navigator.clipboard?.readText().then((text) => text && step(pasteBlock(parseCellBlock(text), shownIds, columns, { shotId: shot.id, columnId: column.id }))),
      },
      { label: "Clear cell", shortcut: "Del", disabled: !canClear(column), onSelect: () => found && step(column.write!(project, found.shot, "")) },
      ...(columns.some((c) => c.id === "setup") ? [{ label: "Setup", sub: setupMenu(project, [shot.id]) }] : []),
      "separator",
      ...(canFilter(column)
        ? [false, true].map((not) => ({
            label: not ? "Hide shots with" : "Show only shots with",
            sub: (values.length > 0 ? values : [""]).map((v) => filterItem({ field: column.id, not, value: v })),
          }))
        : []),
      { label: "Hide row", onSelect: () => session().hideTableRow(shot.id) },
      { label: `Hide column "${column.label}"`, disabled: column.id === "shot", onSelect: () => hideColumn(column) },
      SHOW_ALL,
      "separator",
      { label: "Show on script", onSelect: () => commands.jumpToShot(shot.id) },
      ...boardLinks(project, shot.id),
      { label: "Hide shot on the script", shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot },
      { label: "Duplicate shot", shortcut: keysFor("duplicate"), onSelect: () => commands.duplicateSelection() },
      { label: "Delete shot", danger: true, onSelect: () => commands.deleteSelection() },
    ]);
  };

  /** Adds a filter from a menu. */
  const filterItem = (f: TableFilter): ContextMenuItem => ({
    label: f.value || "(blank)",
    disabled: filters.some((g) => sameFilter(g, f)),
    onSelect: () => setFilters([...savedFilters, f]),
  });
  const filterItems = (column: TableColumn): ContextMenuItem[] => {
    const values = filterValues(project, column);
    if (values.length === 0) return [];
    const list = (not: boolean) => values.map((value) => filterItem({ field: column.id, not, value }));
    return [{ heading: "Show only" }, ...list(false), "separator", { heading: "Hide" }, ...list(true)];
  };
  const filterMenu = (): ContextMenuItem[] =>
    ordered.filter(canFilter).flatMap((c) => {
      const sub = filterItems(c);
      return sub.length > 0 ? [{ label: c.label, sub }] : [];
    });
  /** A click on a header sorts up, then down, then goes back to the shot order. */
  const cycleSort = (id: string) => setSort(sort?.field !== id ? { field: id, down: false } : sort.down ? null : { field: id, down: true });

  /** Moves a column before or after another; the order covers hidden and turned-off columns too, and other projects' own columns. */
  const placeColumn = (id: string, target: string, after: boolean) => {
    const next = moveColumn(orderColumns(allColumns(project), order).slice(1).map((c) => c.id), id, target, after);
    usePrefsStore.getState().setTableColumnOrder([...next, ...order.filter((o) => !next.includes(o))]);
  };
  const shiftColumn = (column: TableColumn, by: -1 | 1) => {
    const next = columns[columns.indexOf(column) + by];
    if (next && next.id !== "shot") placeColumn(column.id, next.id, by > 0);
  };
  const headerMenu = (e: React.MouseEvent, column: TableColumn) => {
    const at = columns.indexOf(column);
    const filterBy = canFilter(column) ? filterItems(column) : [];
    openContextMenu(e, [
      { label: "Sort up", disabled: sort?.field === column.id && !sort.down, onSelect: () => setSort({ field: column.id, down: false }) },
      { label: "Sort down", disabled: sort?.field === column.id && sort.down, onSelect: () => setSort({ field: column.id, down: true }) },
      { label: "Clear sort", disabled: !sort, onSelect: () => setSort(null) },
      ...(filterBy.length > 0 ? [{ label: "Filter", sub: filterBy }] : []),
      "separator",
      { label: "Normal width", disabled: widths[column.id] === undefined, onSelect: () => setWidth(column, null) },
      { label: "Reset all column widths", disabled: Object.keys(widths).length === 0, onSelect: () => Object.keys(widths).forEach((id) => usePrefsStore.getState().setTableColumnWidth(id, null)) },
      "separator",
      { label: "Move left", disabled: column.id === "shot" || at <= 1, onSelect: () => shiftColumn(column, -1) },
      { label: "Move right", disabled: column.id === "shot" || at >= columns.length - 1, onSelect: () => shiftColumn(column, 1) },
      { label: "Reset column order", disabled: order.length === 0, onSelect: () => usePrefsStore.getState().setTableColumnOrder([]) },
      "separator",
      { label: `Hide column "${column.label}"`, disabled: column.id === "shot", onSelect: () => hideColumn(column) },
      SHOW_ALL,
    ]);
  };
  // Drag a header onto another to move it; the Shot column stays first.
  const dropSide = (e: React.DragEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2;
  };
  const endDrag = () => {
    setDragCol(null);
    setDropAt(null);
  };
  const headerDrag = (c: TableColumn) =>
    c.id === "shot"
      ? {}
      : {
          draggable: true,
          onDragStart: (e: React.DragEvent<HTMLElement>) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/x-table-column", c.id);
            setDragCol(c.id);
          },
          onDragEnd: endDrag,
        };
  const headerDrop = (c: TableColumn) => ({
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!dragCol) return;
      e.preventDefault();
      const after = c.id === "shot" ? true : dropSide(e);
      if (dropAt?.id !== c.id || dropAt.after !== after) setDropAt({ id: c.id, after });
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      if (!dragCol) return;
      e.preventDefault();
      if (c.id === "shot") {
        const first = columns[1];
        if (first) placeColumn(dragCol, first.id, false);
      } else placeColumn(dragCol, c.id, dropSide(e));
      endDrag();
    },
  });

  const sceneMenu = (e: React.MouseEvent, sceneId: string) => {
    session().select("scene", sceneId);
    openContextMenu(e, [
      {
        label: "Add shot here",
        onSelect: () => {
          const shot = createShot(project);
          step(edits.addShot(sceneId, shot));
          session().setSceneCollapsed(sceneId, false);
          session().select("shot", shot.id);
        },
      },
      "separator",
      { label: "Go to scene on script", onSelect: () => void commands.jumpToScene(sceneId) },
      { label: "Hide scene rows", onSelect: () => session().hideTableRow(sceneId) },
      { label: "Hide scene on the script", shortcut: keysFor("hideScene"), onSelect: commands.hideSelectedScene },
      SHOW_ALL,
      "separator",
      { label: "Duplicate scene", shortcut: keysFor("duplicate"), onSelect: () => commands.duplicateSelection() },
      { label: "Delete scene", danger: true, onSelect: () => commands.deleteSelection() },
    ]);
  };
  const addScene = () => {
    const scene = createScene();
    step(edits.addScene(scene));
    session().select("scene", scene.id);
  };
  const targetSceneId = edits.findShot(project, selectedShotId)?.scene.id ?? (selection?.kind === "scene" ? selection.ids[0] : undefined) ?? project.scenes[project.scenes.length - 1]?.id;
  const addShot = () => {
    if (!targetSceneId) return;
    const shot = createShot(project);
    step(edits.addShot(targetSceneId, shot));
    session().setSceneCollapsed(targetSceneId, false);
    session().select("shot", shot.id);
  };

  const totalShots = project.scenes.reduce((n, s) => n + s.shots.length, 0);
  const hiddenByFilter = inOrder.reduce((n, r) => n + r.hiddenByFilter, 0);
  const allShots = project.scenes.flatMap((s) => s.shots);
  const totalMinutes = project.scenes.reduce((n, s) => n + sceneMinutes(s), 0);
  const totalLength = sceneLength(project, allShots.map((s) => s.id));
  const width = columns.reduce((n, c) => n + widthOf(c), 0);

  const grid = useRef<Grid>(null!);
  grid.current = {
    cellProps,
    click: (cell, shot, column) => {
      activate(cell);
      if (column.cycles) cycle(shot, column);
    },
    doubleClick: (cell) => void (cell.columnId === "shot" ? commands.jumpToShot(cell.rowId) : startEdit(cell)),
    menu: cellMenu,
  };
  const shotRow = (scene: Scene, shot: Shot) => {
    const at = active?.rowId === shot.id ? active.columnId : undefined;
    return (
      <ShotLine
        key={shot.id}
        shot={shot}
        columns={columns}
        values={columns.map((column) => column.read(project, scene, shot))}
        selected={shot.id === selectedShotId}
        active={at}
        editing={at ? cellProps({ rowId: shot.id, columnId: at }).editing : null}
        grid={grid}
      />
    );
  };

  return (
    <div
      className="shot-table"
      // Dropping a CSV on the table opens Import with it.
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files[0];
        if (!file || !/\.(csv|tsv|txt)$/i.test(file.name)) return;
        e.preventDefault();
        void file.text().then((text) => {
          session().setImportText({ text, name: file.name });
          session().setImportOpen(true);
        });
      }}
    >
      <div className="shot-table-bar">
        {ordered.some((c) => c.id === "setup") && <TableSwitch />}
        <label className="scene-search">
          <Search size={14} strokeWidth={1.75} aria-hidden="true" />
          <input placeholder="Search shots" aria-label="Search shots" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSearch("")} />
        </label>
        {filters.map((f) => (
          <span key={`${f.field}-${f.not}-${f.value}`} className="table-chip">
            <span className="table-chip-text">{filterLabel(ordered, f)}</span>
            <button type="button" aria-label={`Remove filter ${filterLabel(ordered, f)}`} onClick={() => setFilters(savedFilters.filter((g) => !sameFilter(g, f)))}>
              <X size={12} strokeWidth={2} />
            </button>
          </span>
        ))}
        <Dropdown.Root modal={false}>
          <Dropdown.Trigger className="tool-btn">
            <Plus size={13} strokeWidth={2} /> Filter
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content className="menu" align="start" sideOffset={4}>
              <FilterRows items={filterMenu} />
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
        <span className="shot-table-spacer" />
        <label className="table-group" title="Group rows by scene or scheduled date, or show one list of every shot">
          <CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" />
          <select aria-label="Group rows by" value={groupBy} onChange={(e) => usePrefsStore.getState().setTableGroupBy(e.target.value as "scene" | "date" | "none")}>
            <option value="scene">By scene</option>
            <option value="date">By date</option>
            <option value="none">No groups</option>
          </select>
        </label>
        <Dropdown.Root modal={false}>
          <Dropdown.Trigger className="tool-btn">
            <Columns3 size={14} strokeWidth={1.75} /> Columns · {columns.length}
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content className="menu" align="end" sideOffset={4}>
              {ordered.filter((c) => c.id !== "shot").map((c) => (
                <Dropdown.CheckboxItem
                  key={c.id}
                  className="menu-item"
                  checked={!hidden.includes(c.id)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(on) => setColumnHidden(c.id, !on)}
                >
                  <span className="menu-mark">{hidden.includes(c.id) ? "" : "✓"}</span>
                  <span className="menu-text">{c.label}</span>
                </Dropdown.CheckboxItem>
              ))}
              <Dropdown.Separator className="menu-separator" />
              <Dropdown.Item className="menu-item" onSelect={() => session().setSettingsOpen(true, "columns")}>
                <span className="menu-mark" />
                <span className="menu-text">Add or turn off columns…</span>
              </Dropdown.Item>
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
        <button type="button" className="tool-btn" onClick={() => session().setImportOpen(true)}>
          Import…
        </button>
        <button type="button" className="tool-btn" onClick={() => void commands.exportShotListCsv()}>
          Export CSV
        </button>
        <button type="button" className="tool-btn" onClick={commands.requestExportShotListPdf}>
          Export PDF…
        </button>
        <button type="button" className="tool-btn" onClick={addScene}>
          <Plus size={13} strokeWidth={2} /> Scene
        </button>
        <button type="button" className="tool-btn" disabled={!targetSceneId} onClick={addShot}>
          <Plus size={13} strokeWidth={2} /> Shot
        </button>
      </div>

      <div className="shot-table-scroll" aria-label="Shot list" {...gridProps}>
        <table style={{ width: `${width}rem`, zoom }}>
          <colgroup>
            {columns.map((c) => (
              <col key={c.id} style={{ width: `${widthOf(c)}rem` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.id}
                  scope="col"
                  className={[
                    c.id === "shot" ? "pin" : "th-move",
                    dragCol === c.id ? "th-dragging" : "",
                    dropAt?.id === c.id && dragCol !== c.id ? (dropAt.after ? "th-drop-after" : "th-drop-before") : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  title={c.id === "shot" ? "Click to sort" : "Click to sort · drag to move this column"}
                  aria-sort={sort?.field === c.id ? (sort.down ? "descending" : "ascending") : undefined}
                  onClick={() => cycleSort(c.id)}
                  onContextMenu={(e) => headerMenu(e, c)}
                  {...headerDrag(c)}
                  {...headerDrop(c)}
                >
                  {c.label}
                  {sort?.field === c.id && (sort.down ? <ArrowDown className="th-sort" size={11} strokeWidth={2.25} /> : <ArrowUp className="th-sort" size={11} strokeWidth={2.25} />)}
                  {handle(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupBy === "date" &&
              dateGroups.map((g) => {
                const folded = !searching && !!foldedDates[g.date];
                const ids = g.items.map((i) => i.shot.id);
                const length = sceneLength(project, ids);
                const minutes = shotMinutes(g.items);
                const Fold = folded ? ChevronRight : ChevronDown;
                const label = g.date ? formatExcelDate(g.date, project.settings.captions.dateFormat) || g.date : "No date";
                return [
                  <tr key={`date:${g.date}`} className="table-scene table-date">
                    <th className="pin" scope="row">
                      <button type="button" className="table-fold" aria-label={folded ? `Expand ${label}` : `Collapse ${label}`} onClick={() => setFoldedDates({ ...foldedDates, [g.date]: !folded })}>
                        <Fold size={13} strokeWidth={1.75} />
                      </button>
                    </th>
                    <td colSpan={columns.length - 1}>
                      <span className="table-slug">{label}</span>
                      <span className="table-scene-meta">
                        {g.items.length} {g.items.length === 1 ? "shot" : "shots"}
                        {minutes ? ` · Est. ${formatMinutes(minutes)}` : ""}
                        {length.lineCount ? ` · ${formatEighths(length.eighths)} pgs` : ""}
                      </span>
                    </td>
                  </tr>,
                  ...(folded ? [] : g.items.map((i) => shotRow(i.scene, i.shot))),
                ];
              })}
            {flat.map((i) => shotRow(i.scene, i.shot))}
            {groupBy === "scene" && rows.map(({ scene, sceneIndex, shots }) => {
              if (searching && shots.length === 0) return null;
              const folded = !searching && !!collapsed[scene.id];
              const length = sceneLength(project, scene.shots.map((s) => s.id));
              const minutes = sceneMinutes(scene);
              const Fold = folded ? ChevronRight : ChevronDown;
              return [
                <tr key={scene.id} data-scene-id={scene.id} onContextMenu={(e) => sceneMenu(e, scene.id)} className={`table-scene${selection?.kind === "scene" && selection.ids[0] === scene.id ? " selected" : ""}`}>
                  <th className="pin" scope="row">
                    <button type="button" className="table-fold" aria-label={folded ? `Expand scene ${sceneNumber(project, sceneIndex)}` : `Collapse scene ${sceneNumber(project, sceneIndex)}`} onClick={() => session().setSceneCollapsed(scene.id, !folded)}>
                      <Fold size={13} strokeWidth={1.75} />
                    </button>
                    {sceneNumber(project, sceneIndex)}
                  </th>
                  <td colSpan={columns.length - 1} onClick={() => session().select("scene", scene.id)}>
                    <span className="table-slug">
                      {[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ")}
                      {scene.heading.time ? ` - ${scene.heading.time}` : ""}
                    </span>
                    <span className="table-scene-meta">
                      {folded ? `${scene.shots.length} shots · ` : ""}
                      {minutes ? `Est. ${formatMinutes(minutes)}` : ""}
                      {minutes && length.lineCount ? " · " : ""}
                      {length.lineCount ? `${formatEighths(length.eighths)} pgs` : ""}
                    </span>
                  </td>
                </tr>,
                ...(folded
                  ? []
                  : shots.map((shot) => shotRow(scene, shot))),
              ];
            })}
          </tbody>
        </table>
        {project.scenes.length === 0 && <p className="scene-list-empty">No scenes yet. Add a scene, then add its shots.</p>}
      </div>
      <KeepPlace box={gridRef} selectedId={selectedShotId ?? (selection?.kind === "scene" ? selection.ids[0] : undefined)} />

      <div className="shot-table-foot">
        <span>
          {project.scenes.length} {project.scenes.length === 1 ? "scene" : "scenes"} · {totalShots} {totalShots === 1 ? "shot" : "shots"}
          {hiddenByFilter > 0 ? ` · ${hiddenByFilter} hidden by filter` : ""}
          {hiddenCount > 0 && (
            <>
              {" · "}
              <button type="button" className="table-foot-link" title={withKey("Show everything hidden", "showAll")} onClick={showAll}>
                {withKey(`${hiddenCount} hidden · show all`, "showAll")}
              </button>
            </>
          )}
          {sortColumn && (
            <>
              {" · "}
              <button type="button" className="table-foot-link" title="Back to the shot order" onClick={() => setSort(null)}>
                Sorted by {sortColumn.label} · clear
              </button>
            </>
          )}
        </span>
        <TableZoom />
        <span>
          {totalMinutes ? `Est. ${formatMinutes(totalMinutes)}` : ""}
          {totalMinutes && totalLength.lineCount ? " · " : ""}
          {totalLength.lineCount ? `${formatEighths(totalLength.eighths)} pgs` : ""}
        </span>
      </div>
    </div>
  );
}

/** What the rows ask of the table. It is always the latest, though a row is drawn again only when it changes. */
type Grid = {
  cellProps: ReturnType<typeof useGridCells<Shot>>["cellProps"];
  click: (cell: Cell, shot: Shot, column: TableColumn) => void;
  doubleClick: (cell: Cell) => void;
  menu: (e: React.MouseEvent, shot: Shot, column: TableColumn) => void;
};

type ShotLineProps = {
  shot: Shot;
  columns: TableColumn[];
  /** What each column shows. */
  values: CellValue[];
  selected: boolean;
  /** The column of the active cell, when it is in this row. */
  active: string | undefined;
  /** The text being typed in it. */
  editing: string | null;
  grid: RefObject<Grid>;
};

const sameValue = (a: CellValue, b: CellValue) => a.text === b.text && a.inherited === b.inherited && a.from === b.from && a.chips?.join("\n") === b.chips?.join("\n");
const sameLine = (a: ShotLineProps, b: ShotLineProps) =>
  a.shot === b.shot && a.columns === b.columns && a.selected === b.selected && a.active === b.active && a.editing === b.editing && a.values.every((value, i) => sameValue(value, b.values[i]!));

/** One shot. A long list has hundreds, so it is drawn again only when something in it changed. */
const ShotLine = memo(function ShotLine({ shot, columns, values, selected, active, editing, grid }: ShotLineProps) {
  return (
    <tr data-shot-id={shot.id} className={`table-shot${selected ? " selected" : ""}${shot.status === "cut" ? " is-cut" : ""}`}>
      {columns.map((column, i) => {
        const cell = { rowId: shot.id, columnId: column.id };
        const isActive = active === column.id;
        return (
          <GridCell
            key={column.id}
            id={`${shot.id}:${column.id}`}
            column={column}
            value={values[i]!}
            pinned={column.id === "shot"}
            active={isActive}
            editing={isActive ? editing : null}
            onEditText={(text) => grid.current.cellProps(cell).onEditText(text)}
            onEditKey={(e) => grid.current.cellProps(cell).onEditKey(e)}
            onEditBlur={() => grid.current.cellProps(cell).onEditBlur()}
            onClick={() => grid.current.click(cell, shot, column)}
            onDoubleClick={() => grid.current.doubleClick(cell)}
            onContextMenu={(e) => grid.current.menu(e, shot, column)}
          >
            {shotCell(column, shot, values[i]!.text)}
          </GridCell>
        );
      })}
    </tr>
  );
}, sameLine);

/** The Filter menu's rows, worked out only when it opens. */
const FilterRows = ({ items }: { items: () => ContextMenuItem[] }) => {
  const rows = items();
  return rows.length > 0 ? <MenuRows items={rows} /> : <Dropdown.Label className="menu-label">Nothing to filter by yet</Dropdown.Label>;
};

/** Cells drawn as more than text: the shot's color, status, priority and checkboxes. */
function shotCell(column: TableColumn, shot: Shot, text: string): React.ReactNode {
  if (column.id === "shot")
    return (
      <>
        <span className="table-dot" style={{ background: shot.color }} />
        {text}
      </>
    );
  if (column.cycles === "check") {
    const checked = text === "Yes";
    const Icon = checked ? SquareCheck : Square;
    // Text that is neither yes nor no is shown as it is.
    return text && !checked ? text : <Icon className={checked ? "table-check is-on" : "table-check"} size={14} strokeWidth={1.75} role="img" aria-label={checked ? "Yes" : "No"} />;
  }
  if (!column.cycles) return undefined;
  const key = column.cycles === "status" ? shot.status : shot.priority;
  const Icon = (column.cycles === "status" ? STATUS_ICON : PRIORITY_ICON)[key] ?? (column.cycles === "status" ? Circle : Star);
  return (
    <span className={`table-choice ${column.cycles}-${key}`}>
      <Icon size={12} strokeWidth={2} />
      {text}
    </span>
  );
}
