/*
 * The shots as a table, on the Table tab. Same
 * shots in the same order, under foldable scene rows. Cells edit in place and
 * take blocks pasted from a spreadsheet.
 */
import { sceneNumber } from "../../model/numbering";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Search, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, type CSSProperties, type PointerEvent, type RefObject } from "react";
import * as commands from "../../commands";
import { boardLinks } from "../boardMenus";
import { MenuRows, openContextMenu, openMenuAt, type ContextMenuItem } from "../ContextMenu";
import { pickKeys, type PickKeys } from "../../lib/picking";
import * as edits from "../../model/edits";
import { withFilmed } from "../../model/filmedColumns";
import { formatEighths, sceneLength } from "../../model/pageLength";
import { isChecked } from "../../model/customFields";
import { nextPriority, nextStatus } from "../../model/shotList";
import { sceneMinutes } from "../../model/setups";
import {
  canFilter,
  cellValues,
  filterLabel,
  filterValues,
  formatMinutes,
  orderColumns,
  projectColumns,
  sameFilter,
  sortShots,
  tableRows,
  type CellValue,
  type TableColumn,
  type TableFilter,
} from "../../model/shotTable";
import type { Scene, Shot } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import { CheckCell, ChoiceMark, ColumnsMenu, GridCell, TableSwitch, TableZoom, useColumnHeads, useColumnOrder } from "./GridParts";
import { KeepPlace } from "./KeepPlace";
import { setupMenu } from "./setupMenu";
import { pickedMenu } from "./shotMenu";
import { useGridCells, type Cell } from "./useGridCells";
import { keysFor, useShortcutKeys, withKey } from "../../hooks/useShortcutKeys";

const session = () => useSessionStore.getState();
/** One undo step. Putting a shot in a setup also says what that changed. */
const step = commands.applyLinking;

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
  const order = useColumnOrder("shots");
  // Which columns there are is up to the settings alone, so other edits keep the same ones.
  const ordered = useMemo(() => orderColumns(projectColumns(project).map(withFilmed), order), [order, project.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const columns = useMemo(() => ordered.filter((c) => c.id === "shot" || !hidden.includes(c.id)), [ordered, hidden]);
  // A filter or sort on a column that's turned off waits until the column is back.
  const filters = useMemo(() => savedFilters.filter((f) => ordered.some((c) => c.id === f.field)), [savedFilters, ordered]);
  const sortColumn = ordered.find((c) => c.id === sort?.field);
  const zoom = usePrefsStore((s) => s.tableZoom);
  const { widthOf, handle, headProps, headItems } = useColumnHeads("shots", ordered, columns);
  const inOrder = useMemo(
    () =>
      tableRows(project, search, filters, columns, ordered)
        .filter((r) => !hiddenRows.includes(r.scene.id))
        .map((r) => ({ ...r, shots: r.shots.filter((shot) => !hiddenRows.includes(shot.id)) })),
    [project, search, filters, columns, ordered, hiddenRows]
  );
  const hiddenCount = hiddenRows.length + hidden.length;
  // Sorting stays inside each scene.
  const down = !!sort?.down;
  const rows = useMemo(
    () => (sortColumn ? inOrder.map((r) => ({ ...r, shots: sortShots(project, r.shots.map((shot) => ({ scene: r.scene, shot })), sortColumn, down).map((i) => i.shot) })) : inOrder),
    [inOrder, project, sortColumn, down]
  );

  const searching = search.trim() !== "";
  // Shots in the order they show, for keyboard moves and pasting.
  const shownShots = rows.flatMap((r) => (searching || !collapsed[r.scene.id] ? r.shots : []));
  const shownIds = shownShots.map((s) => s.id);
  // A selected line or note highlights its shot's row.
  const selectedMark = selection?.kind === "mark" ? edits.findMark(project, selection.ids[0]) : undefined;
  const selectedShotId = selection?.kind === "shot" ? selection.ids[0] : selectedMark ? edits.markShotId(selectedMark) : undefined;
  /** The picked shots, when there are several. */
  const several = selection?.kind === "shot" && selection.ids.length > 1 ? selection.ids : [];
  const pickedWith = (id: string) => (several.includes(id) ? several : [id]);

  const shotOf = (id: string) => edits.findShot(project, id);
  const cycle = (shot: Shot, column: TableColumn) => {
    const { lists } = project.settings;
    const next = column.cycles === "check" ? (isChecked(shot.custom?.[column.id]) ? "" : "Yes") : column.cycles === "status" ? nextStatus(shot.status, lists) : nextPriority(shot.priority, lists);
    write({ rowId: shot.id, columnId: column.id }, next);
  };
  const { gridRef, active, setActive, activate, startEdit, canClear, write, paste, gridProps, cellProps } = useGridCells<Shot>({
    project,
    rowIds: shownIds,
    columns,
    find: (now, id) => {
      const found = edits.findShot(now, id);
      return found ? { scene: found.scene, row: found.shot } : undefined;
    },
    select: (id, keys, alone) => {
      if (!keys && !alone && several.includes(id)) return commands.pickFrom(id);
      if (keys || several.length > 0 || selection?.kind !== "shot" || selection.ids[0] !== id) commands.pick("shot", id, shownIds, keys);
    },
    isPicked: (id) => several.includes(id),
    picked: pickedWith,
    step,
    cycle,
    openMenu: (cell, x, y) => {
      if (cell.columnId !== "setup") return false;
      openMenuAt(x, y, setupMenu(project, pickedWith(cell.rowId)));
      return true;
    },
  });

  // Selecting a shot elsewhere moves the active cell to its row.
  useEffect(() => {
    if (selectedShotId && active?.rowId !== selectedShotId && !several.includes(active?.rowId ?? "") && shownIds.includes(selectedShotId)) {
      setActive({ rowId: selectedShotId, columnId: active?.columnId ?? "shot" });
    }
  }, [selectedShotId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Dragging over rows picks them, from the one it started on. */
  const dragged = useRef<{ from: Cell; to: string } | null>(null);
  const cellAt = (e: PointerEvent): Cell | undefined => {
    const [rowId, columnId] = (e.target as Element).closest<HTMLElement>("[data-cell]")?.dataset.cell?.split(/:(.*)/) ?? [];
    return rowId && columnId ? { rowId, columnId } : undefined;
  };
  const dragPicks = {
    onPointerDown: (e: PointerEvent) => {
      const from = e.pointerType === "mouse" && e.button === 0 && !pickKeys(e) ? cellAt(e) : undefined;
      dragged.current = from ? { from, to: from.rowId } : null;
    },
    onPointerOver: (e: PointerEvent) => {
      const drag = dragged.current;
      const to = drag && e.buttons === 1 ? cellAt(e)?.rowId : undefined;
      if (!drag || !to || to === drag.to) return;
      if (drag.to === drag.from.rowId) {
        commands.pick("shot", drag.from.rowId, shownIds);
        setActive(drag.from);
        gridRef.current?.focus({ preventScroll: true });
      }
      drag.to = to;
      commands.pick("shot", to, shownIds, { shift: true, toggle: false });
    },
  };

  const showAll = () => commands.showAllHidden();
  const hideColumn = (column: TableColumn) => column.id !== "shot" && usePrefsStore.getState().setTableColumnHidden(column.id, true);
  const SHOW_ALL: ContextMenuItem = { label: "Show everything hidden", shortcut: keysFor("showAll"), onSelect: showAll };

  const cellMenu = (e: React.MouseEvent, shot: Shot, column: TableColumn) => {
    const cell: Cell = { rowId: shot.id, columnId: column.id };
    activate(cell);
    const found = shotOf(shot.id);
    const value = found ? column.read(project, found.scene, found.shot).text : "";
    const values = found && canFilter(column) ? cellValues(column, project, found.scene, found.shot) : [];
    const pasteHere: ContextMenuItem = { label: "Paste", shortcut: "Ctrl+V", disabled: !column.write || column.readOnly, onSelect: () => void navigator.clipboard?.readText().then((text) => text && paste(text, cell)) };
    const clearHere = (label: string): ContextMenuItem => ({ label, shortcut: "Del", disabled: !canClear(column), onSelect: () => write(cell, "") });
    if (several.includes(shot.id)) return openContextMenu(e, pickedMenu(project, several, [pasteHere, clearHere("Clear cells")]));
    openContextMenu(e, [
      { label: "Copy cell", shortcut: "Ctrl+C", onSelect: () => void navigator.clipboard?.writeText(value) },
      pasteHere,
      clearHere("Clear cell"),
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
      "separator",
      commands.deleteLinesEntry(shot.id),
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

  const headerMenu = (e: React.MouseEvent, column: TableColumn) => {
    const filterBy = canFilter(column) ? filterItems(column) : [];
    openContextMenu(e, [
      { label: "Sort up", disabled: sort?.field === column.id && !sort.down, onSelect: () => setSort({ field: column.id, down: false }) },
      { label: "Sort down", disabled: sort?.field === column.id && sort.down, onSelect: () => setSort({ field: column.id, down: true }) },
      { label: "Clear sort", disabled: !sort, onSelect: () => setSort(null) },
      ...(filterBy.length > 0 ? [{ label: "Filter", sub: filterBy }] : []),
      "separator",
      ...headItems(column),
      "separator",
      { label: `Hide column "${column.label}"`, disabled: column.id === "shot", onSelect: () => hideColumn(column) },
      SHOW_ALL,
    ]);
  };
  const sceneMenu = (e: React.MouseEvent, sceneId: string) => {
    session().select("scene", sceneId);
    openContextMenu(e, [
      {
        label: "Add shot here",
        onSelect: () => commands.newShot(sceneId),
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
  const targetSceneId = edits.findShot(project, selectedShotId)?.scene.id ?? (selection?.kind === "scene" ? selection.ids[0] : undefined) ?? project.scenes[project.scenes.length - 1]?.id;
  const addShot = () => targetSceneId && commands.newShot(targetSceneId);

  const totalShots = project.scenes.reduce((n, s) => n + s.shots.length, 0);
  const hiddenByFilter = inOrder.reduce((n, r) => n + r.hiddenByFilter, 0);
  const allShots = project.scenes.flatMap((s) => s.shots);
  const totalMinutes = project.scenes.reduce((n, s) => n + sceneMinutes(s), 0);
  const totalLength = sceneLength(project, allShots.map((s) => s.id));
  const width = columns.reduce((n, c) => n + widthOf(c), 0);

  const grid = useRef<Grid>(null!);
  grid.current = {
    cellProps,
    click: (cell, shot, column, keys) => {
      activate(cell, keys);
      if (column.cycles && !keys) cycle(shot, column);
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
        selected={shot.id === selectedShotId || several.includes(shot.id)}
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
        <TableSwitch />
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
        <ColumnsMenu columns={ordered.filter((c) => c.id !== "shot")} isShown={(id) => !hidden.includes(id)} onShow={(id, on) => setColumnHidden(id, !on)} count={columns.length} />
        <button type="button" className="tool-btn" onClick={() => session().setImportOpen(true)}>
          Import…
        </button>
        <button type="button" className="tool-btn" onClick={commands.newScene}>
          <Plus size={13} strokeWidth={2} /> Scene
        </button>
        <button type="button" className="tool-btn" disabled={!targetSceneId} onClick={addShot}>
          <Plus size={13} strokeWidth={2} /> Shot
        </button>
      </div>

      <div className="shot-table-scroll" aria-label="Shot list" {...gridProps}>
        <table style={{ width: `${width}rem`, zoom, "--pin": `${widthOf(columns[0]!)}rem` } as CSSProperties}>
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
                  title={c.id === "shot" ? "Click to sort" : "Click to sort · drag to move this column"}
                  aria-sort={sort?.field === c.id ? (sort.down ? "descending" : "ascending") : undefined}
                  onClick={() => cycleSort(c.id)}
                  onContextMenu={(e) => headerMenu(e, c)}
                  {...headProps(c)}
                >
                  {c.label}
                  {sort?.field === c.id && (sort.down ? <ArrowDown className="th-sort" size={11} strokeWidth={2.25} /> : <ArrowUp className="th-sort" size={11} strokeWidth={2.25} />)}
                  {handle(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody {...dragPicks}>
            {rows.map(({ scene, sceneIndex, shots }) => {
              if (searching && shots.length === 0) return null;
              const folded = !searching && !!collapsed[scene.id];
              const length = sceneLength(project, scene.shots.map((s) => s.id));
              const minutes = sceneMinutes(scene);
              const Fold = folded ? ChevronRight : ChevronDown;
              return [
                <tr key={scene.id} data-scene-id={scene.id} onContextMenu={(e) => sceneMenu(e, scene.id)} className={`table-scene${selection?.kind === "scene" && selection.ids[0] === scene.id ? " selected" : ""}`}>
                  <th className="pin" scope="row" onClick={() => session().select("scene", scene.id)}>
                    <button
                      type="button"
                      className="table-fold"
                      aria-label={folded ? `Expand scene ${sceneNumber(project, sceneIndex)}` : `Collapse scene ${sceneNumber(project, sceneIndex)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        session().setSceneCollapsed(scene.id, !folded);
                      }}
                    >
                      <Fold size={13} strokeWidth={1.75} />
                    </button>
                    {sceneNumber(project, sceneIndex)}
                  </th>
                  <td colSpan={columns.length - 1} onClick={() => session().select("scene", scene.id)}>
                    <span className="table-scene-name">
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
          {several.length > 0 ? ` · ${several.length} picked, typing in one fills them all` : ""}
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
  click: (cell: Cell, shot: Shot, column: TableColumn, keys?: PickKeys) => void;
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

const sameValue = (a: CellValue, b: CellValue) => a.text === b.text && a.inherited === b.inherited && a.from === b.from && a.planned === b.planned && a.chips?.join("\n") === b.chips?.join("\n");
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
            onClick={(e) => grid.current.click(cell, shot, column, pickKeys(e))}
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
  if (column.cycles === "check") return <CheckCell text={text} />;
  if (!column.cycles) return undefined;
  return <ChoiceMark field={column.cycles} value={shot[column.cycles]} label={text} />;
}
