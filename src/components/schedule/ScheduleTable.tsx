/*
 * The schedule: every day with what is shot on it, in order. Rows are
 * neighbors of one setup, shots without a setup, time blocks, and scenes that
 * were put on the day as one.
 */
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import * as commands from "../../commands";
import { sceneColor, setupColor } from "../../model/colors";
import { formatExcelDate } from "../../lib/dateFormat";
import { castTimes, dayCast, filmedShots, setCastIn, type CastCall, type CastTime } from "../../model/dayCast";
import { pickKeys, type PickKeys } from "../../lib/picking";
import type { Edit } from "../../model/edits";
import { blockName, clockMinutes, DAY_START, dayName, dayPlans, dayTitle, dayTree, hasLunch, isBefore, itemId, moveDay, moveRow, rowOf, shotRows, type DayPlan, type DayRow } from "../../model/schedule";
import { dayColumnFixed, dayColumns, dayColumnUsual, looseText, MIXED, rowName, type DayColumn } from "../../model/scheduleTable";
import type { Level } from "../../model/levels";
import { choiceEntries } from "../../model/registry";
import { formatClock, formatMinutes, orderColumns } from "../../model/shotTable";
import { firstToFilm } from "../../model/takes";
import { fieldOn } from "../../model/shotFields";
import type { Project, Scene, ShootDay } from "../../model/types";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";
import { useScenePages } from "../../stores/scriptPlan";
import { useSessionStore } from "../../stores/sessionStore";
import { boardLinks, setupLinks } from "../boardMenus";
import { openContextMenu, openMenuAt, type ContextMenuItem } from "../ContextMenu";
import { CheckCell, ChoiceMark, ColumnsMenu, GridCell, TableSwitch, TableZoom, useColumnHeads, useColumnOrder } from "../scenes/GridParts";
import { ShowMenu, useLevels } from "../scenes/ShowMenu";
import { choiceMenus, pickedHeading } from "../scenes/shotMenu";
import { useGridCells } from "../scenes/useGridCells";
import type { Dragged, DropPlace } from "./ScheduleDrag";
import { UnitFold } from "./UnitFold";
import { UnitTag } from "./UnitTag";

const session = () => useSessionStore.getState();
const step = commands.applySchedule;
/** Columns with something of a time block, or that show the day. Its reason takes the place of the others next to it. */
const NOT_SPANNED = ["start", "minutes", "calls"];

/** The first and last column a time block's reason is across: the description, and what is beside it. */
function reasonSpan(columns: DayColumn[]): [number, number] {
  let first = columns.findIndex((column) => column.id === "description");
  let last = first;
  while (first > 0 && !NOT_SPANNED.includes(columns[first - 1]!.id)) first--;
  while (last < columns.length - 1 && !NOT_SPANNED.includes(columns[last + 1]!.id)) last++;
  return [first, last];
}
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Setups and loose shots of some rows: "9 setups · 2 shots". Without setups listed, every shot, or the scenes. */
function countText(rows: DayRow[], levels: Level[]): string {
  if (!levels.includes("setups")) {
    const [what, word] = levels.includes("shots") ? [rows.flatMap((row) => row.shots), "shot"] : [rows.flatMap((row) => row.scene ?? []), "scene"];
    const count = new Set<object>(what).size;
    return count > 0 ? plural(count, word) : "";
  }
  const setups = new Set(rows.flatMap((row) => row.setup?.id ?? [])).size;
  const loose = new Set(rows.flatMap((row) => (row.setup ? [] : row.shots))).size;
  return [setups > 0 && plural(setups, "setup"), loose > 0 && plural(loose, "shot")].filter(Boolean).join(" · ");
}

export function ScheduleTable() {
  const project = useProjectStore((s) => s.project);
  const selection = useSessionStore((s) => s.selection);
  const dayRow = useSessionStore((s) => s.dayRow);
  const folded = useSessionStore((s) => s.foldedDays);
  const openSetups = useSessionStore((s) => s.openSetups);
  const foldedScenes = useSessionStore((s) => s.foldedScenes);
  const { setFoldedDays, setOpenSetups, setFoldedScenes } = useSessionStore.getState();
  const zoom = usePrefsStore((s) => s.tableZoom);
  const hints = usePrefsStore((s) => s.toolHints);
  const columnOrder = useColumnOrder("schedule");
  const shown = usePrefsStore((s) => s.scheduleColumnsShown);
  const setShown = (id: string, on: boolean) => usePrefsStore.getState().setColumnShown("schedule", id, on);
  const isShown = (id: string) => dayColumnFixed(id) || (shown[id] ?? dayColumnUsual(id));
  /** A time block just added, whose reason is typed next. */
  const [added, setAdded] = useState<string | null>(null);

  const timed = fieldOn(project, "estimatedMinutes");
  const plans = dayPlans(project);
  const levels = useLevels("schedule");
  const trees = useMemo(() => new Map(plans.map((plan) => [plan.day.id, dayTree(plan, levels)])), [plans, levels]);
  const treeOf = (plan: DayPlan) => trees.get(plan.day.id)!;
  const casts = new Map(plans.map((plan) => [plan.day.id, fieldOn(project, "cast") ? dayCast(plan) : []]));
  const people = Math.max(0, ...[...casts.values()].map((cast) => cast.length));
  const realPages = useScenePages();
  const all = useMemo(() => orderColumns(dayColumns(project, people, realPages), columnOrder), [project, people, realPages, columnOrder]);
  const columns = all.filter((column) => isShown(column.id));
  const hasCalls = columns.some((column) => column.id === "calls");
  const { widthOf, handle, headProps, headItems } = useColumnHeads("schedule", all, columns);
  const [reasonFrom, reasonTo] = reasonSpan(columns);
  const isSpanned = (columnId: string) => {
    const at = columns.findIndex((column) => column.id === columnId);
    return at >= reasonFrom && at <= reasonTo;
  };
  /** A scene or setup shot in parts has a row for each, open while anything in that row is. */
  const isOpen = (row: DayRow) => holdsRows(row) && row.items.some((item) => (row.rows ? !foldedScenes.includes(itemId(item)) : openSetups.includes(itemId(item))));
  const setOpen = (row: DayRow, open: boolean) => {
    const [listed, set] = row.rows ? ([foldedScenes, setFoldedScenes] as const) : ([openSetups, setOpenSetups] as const);
    const ids = row.items.map(itemId);
    const others = listed.filter((id) => !ids.includes(id));
    set(open === !row.rows ? [...others, ...ids] : others);
  };
  /** A row, and what is under it while it is open. */
  const withRows = (row: DayRow): DayRow[] => (isOpen(row) ? [row, ...(row.rows?.flatMap(withRows) ?? shotRows(row))] : [row]);
  const rows = plans.flatMap((plan) => (folded.includes(plan.day.id) ? [] : treeOf(plan).flatMap(withRows)));
  const rowAt = (id: string) => rows.find((row) => row.id === id);
  /** The same row in the project as it has become, such as after its setup's time changed. */
  const rowIn = (now: Project, id: string) => (now === project ? rowAt(id) : dayPlans(now).flatMap((plan) => dayTree(plan, levels).flatMap(withRows)).find((row) => row.id === id));

  const selectedId = selection?.ids[0];
  const clicked = rowOf(project, dayRow);
  /** The picked shots, when there are several. A setup's row is one of them once all of its shots are. */
  const several = selection?.kind === "shot" && selection.ids.length > 1 ? selection.ids : [];
  const isSelected = (row: DayRow): boolean =>
    several.length > 0
      ? isShots(row) && row.shots.every((shot) => several.includes(shot.id))
      : !!selection && (selection.kind === "scene" ? !!row.rows && row.scene!.id === selectedId : !row.rows && selection.ids.includes((row.setup ?? row.block ?? row.shots[0])?.id ?? ""));
  /** Of what is there more than once, only the row that was clicked, if one was. */
  const isOne = (row: DayRow) => isSelected(row) && (!clicked || !isSelected(clicked) || row.id === clicked.id);
  const holdsPicked = (row: DayRow): boolean => isOne(row) || (row.rows ? row.rows.some(holdsPicked) : !!row.setup && shotRows(row).some(isOne));
  /** What is picked, or the folded row it is in. */
  const isPicked = (row: DayRow) => isOne(row) || (!isOpen(row) && holdsPicked(row));

  const isPickedRow = (id: string): boolean => {
    const row = several.length > 0 ? rowAt(id) : undefined;
    return !!row && isSelected(row);
  };
  /** An edit goes to the picked rows of the same kind: setups, or shots. */
  const pickedWith = (id: string): string[] => {
    const isSetup = !!rowAt(id)?.setup;
    return isPickedRow(id) ? rows.filter((one) => isSelected(one) && !!one.setup === isSetup).map((one) => one.id) : [id];
  };
  /** Picks several shots, those of a setup by its row. */
  const pickShots = (row: DayRow, keys: PickKeys) =>
    commands.pick("shot", row.shots.map((shot) => shot.id), [...new Set(rows.flatMap((one) => (isShots(one) ? one.shots.map((shot) => shot.id) : [])))], keys, selection?.kind === "setup" && clicked ? clicked.shots.map((shot) => shot.id) : undefined);

  const toggleCheck = (row: DayRow, column: DayColumn) => write({ rowId: row.id, columnId: column.id }, column.read(project, row.scene!, row).text === "Yes" ? "" : "Yes");
  const { active, activate, startEdit, write, gridRef, gridProps, cellProps } = useGridCells<DayRow>({
    project,
    rowIds: rows.map((row) => row.id),
    columns,
    // A time block has no scene, and its cells don't ask for one.
    find: (now, id) => {
      const row = rowIn(now, id);
      return row && { scene: row.scene!, row };
    },
    isPicked: isPickedRow,
    picked: pickedWith,
    select: (id, keys, alone) => {
      const row = rowAt(id);
      if (row && !keys && !alone && isPickedRow(id)) return commands.pickFrom(row.shots[0]!.id);
      if (row && keys && isShots(row)) pickShots(row, keys);
      else if (row?.rows) session().selectDayRow(row.id, "scene", row.scene!.id);
      else if (row) session().selectDayRow(row.id, row.block ? "block" : row.setup ? "setup" : "shot", (row.setup ?? row.block ?? row.shots[0])!.id);
    },
    fixed: (row) => !!row.rows,
    step,
    cycle: (row, column) => (column.cycles === "check" ? toggleCheck(row, column) : startEdit({ rowId: row.id, columnId: column.id })),
    openMenu: ({ rowId, columnId }, x, y) => {
      const row = rowAt(rowId);
      const items = row ? choiceItems(project, row, columns.find((column) => column.id === columnId)!, (label) => write({ rowId, columnId }, label)) : [];
      if (items.length > 0) openMenuAt(x, y, items);
      return items.length > 0;
    },
    spannedBy: ({ rowId, columnId }) => (isSpanned(columnId) && rowAt(rowId)?.block ? "description" : columnId),
  });

  /** The row in hand: the one clicked, or the first of what is selected in the list. */
  const current = rows.find((row) => row.id === clicked?.id && isPicked(row)) ?? rows.find(isPicked);
  const selectedDay = selection?.kind === "day" ? project.days?.find((day) => day.id === selectedId) : undefined;

  // What is picked elsewhere comes into view, in its open day.
  useEffect(() => {
    const day = plans.find((plan) => treeOf(plan).some(holdsPicked))?.day.id;
    if (day && folded.includes(day)) setFoldedDays(folded.filter((id) => id !== day));
    const frame = requestAnimationFrame(() => gridRef.current?.querySelector(current ? `[data-cell="${current.id}:${columns[0]!.id}"]` : "tr.selected .pin")?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [selection?.kind, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!added || !rowOf(project, added)) return;
    const cell = { rowId: added, columnId: "description" };
    setAdded(null);
    activate(cell);
    startEdit(cell);
  }, [added, project]); // eslint-disable-line react-hooks/exhaustive-deps

  const addBlock = (day: ShootDay, before?: string) => {
    setFoldedDays(folded.filter((id) => id !== day.id));
    setAdded(commands.newBlock(day.id, before));
  };
  /** The item after a row on its day. Undefined after the last one. */
  const nextOf = ({ day }: DayPlan, row: DayRow) => {
    const next = day.items[day.items.indexOf(row.items.at(-1)!) + 1];
    return next && itemId(next);
  };
  const planOf = (row: DayRow) => plans.find((plan) => plan.rows.some((one) => one.items.includes(row.items[0]!)))!;
  const addBlockHere = () => {
    if (current) {
      const row = rowAt((!current.flat && current.parent?.id) || current.id)!;
      return addBlock(planOf(row).day, nextOf(planOf(row), row));
    }
    const day = selectedDay ?? project.days?.at(-1);
    if (day) addBlock(day);
  };

  /** Moves what is picked, a row or a day, one step. Null when there is nowhere to go. */
  const movePicked = (by: -1 | 1): Edit | null => {
    if (several.length > 0) return null;
    const edit = selectedDay ? moveDay(selectedDay.id, project.days!.indexOf(selectedDay) + by) : current && moveRow(current.id, by, treeOf(planOf(current)));
    return edit && edit(project) !== project ? edit : null;
  };

  const moveItems = (moveBy: (by: -1 | 1) => Edit): ContextMenuItem[] => [
    { label: "Move up", disabled: moveBy(-1)(project) === project, onSelect: () => step(moveBy(-1)) },
    { label: "Move down", disabled: moveBy(1)(project) === project, onSelect: () => step(moveBy(1)) },
  ];

  const rowMenu = (e: MouseEvent, plan: DayPlan, row: DayRow, columnId: string) => {
    activate({ rowId: row.id, columnId });
    const all = isPickedRow(row.id);
    const ids = all ? commands.selectedItems() : row.items.map(itemId);
    const moveTo: ContextMenuItem = {
      label: "Move to",
      sub: [
        ...plans.filter(({ day }) => all || day !== plan.day).map(({ day }) => ({ label: dayTitle(project, day), onSelect: () => commands.setDay(ids, day.id, !all && !!row.rows) })),
        { label: "New day", onSelect: () => commands.setDay(ids, "new", !all && !!row.rows) },
      ],
    };
    const remove: ContextMenuItem = { label: "Remove", shortcut: "Del", onSelect: () => commands.takeOff(ids) };
    if (all) return openContextMenu(e, [pickedHeading(several), moveTo, "separator", ...choiceMenus(project, several), "separator", remove]);
    const { scene, setup, block } = row;
    const [shot] = row.shots;
    const first = firstToFilm(row.shots);
    openContextMenu(e, [
      ...(row.parent && !row.flat
        ? []
        : ([
            { label: "Add a time block above", onSelect: () => addBlock(plan.day, ids[0]) },
            { label: "Add a time block below", onSelect: () => addBlock(plan.day, nextOf(plan, row)) },
            "separator",
          ] satisfies ContextMenuItem[])),
      ...moveItems((by) => moveRow(row.id, by, treeOf(plan))),
      moveTo,
      "separator",
      ...(first ? [{ label: "Open in On set", onSelect: () => commands.openOnSet(first.id, plan.day.id) }] : []),
      ...(setup && scene ? setupLinks(project, scene, setup.id) : shot && !row.rows ? boardLinks(project, shot.id) : []),
      ...(block ? [{ label: "Duplicate", onSelect: () => commands.copyBlock(block.id) }] : []),
      remove,
    ]);
  };

  const dayMenu = (e: MouseEvent, day: ShootDay) => {
    session().select("day", day.id);
    openContextMenu(e, [
      { label: "Add a time block", onSelect: () => addBlock(day) },
      "separator",
      ...moveItems((by) => moveDay(day.id, project.days!.indexOf(day) + by)),
      "separator",
      { label: "Delete day", shortcut: "Del", danger: true, onSelect: () => void commands.removeDay(day.id) },
    ]);
  };

  /** Delete takes the row off its day. The other keys go to its cells. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.key !== "Delete" && e.key !== "Backspace") || !current || !active) return gridProps.onKeyDown(e);
    e.preventDefault();
    e.stopPropagation();
    commands.takeOff(several.length > 0 ? commands.selectedItems() : current.items.map(itemId));
  };

  const itemRow = (plan: DayPlan, row: DayRow, does: CastTime[], scene?: Scene) => (
    <ItemRow key={row.id} project={project} row={row} scene={scene} open={isOpen(row)} selected={isPicked(row)}>
      {columns.map((own, i) => {
        const isReason = !!row.block && i === reasonFrom;
        if (row.block && i > reasonFrom && i <= reasonTo) return null;
        const column = isReason ? columns.find((c) => c.id === "description")! : own;
        const cell = { rowId: row.id, columnId: column.id };
        const props = cellProps(cell);
        return (
          <GridCell
            key={column.id}
            id={`${row.id}:${column.id}`}
            column={row.rows ? { ...column, readOnly: true } : column}
            value={column.read(project, row.scene!, row)}
            pinned={i === 0 && !isReason}
            span={isReason ? reasonTo - reasonFrom + 1 : undefined}
            {...props}
            // Enter keeps the time block in hand, to move it or set its time next.
            onEditKey={(e) => (isReason && e.key === "Enter" ? gridRef.current?.focus({ preventScroll: true }) : props.onEditKey(e))}
            onClick={(e) => {
              const keys = pickKeys(e);
              activate(cell, isShots(row) ? keys : undefined);
              if (keys) return;
              if (column.cycles === "check") toggleCheck(row, column);
              else if (column.cycles) startEdit(cell);
            }}
            onDoubleClick={() => startEdit(cell)}
            onContextMenu={(e) => rowMenu(e, plan, row, column.id)}
          >
            {column.id === "calls" ? (
              <CastBars cast={casts.get(plan.day.id)!} does={does} fixed={filmedShots(row).length === 0} onToggle={(name, needed) => step(setCastIn(plan.day.id, name, row, needed))} />
            ) : column.id === "setup" && holdsRows(row) ? (
              <>
                <UnitFold className="table-fold" name={rowName(project, row).toLowerCase()} folded={!isOpen(row)} onFold={(fold) => setOpen(row, !fold)} />
                {cellOf(project, row, column, widthOf(column))}
              </>
            ) : (
              cellOf(project, row, column, widthOf(column))
            )}
          </GridCell>
        );
      })}
    </ItemRow>
  );

  const headRow = ({ day, rows: own, end }: DayPlan) => {
    const isFolded = folded.includes(day.id);
    const Fold = isFolded ? ChevronRight : ChevronDown;
    const start = clockMinutes(day.call ?? DAY_START);
    const cast = casts.get(day.id)!;
    const called = !isFolded && hasCalls && cast.length > 0;
    // The names are over their bars, and what is said of the day is on the wider side of them.
    const callsAt = columns.findIndex((column) => column.id === "calls");
    const wide = (from: number, to?: number) => columns.slice(from, to).reduce((n, column) => n + widthOf(column), 0);
    const [before, after] = called ? [callsAt - 1, columns.length - callsAt - 1] : [columns.length - 1, 0];
    const saysBefore = !called || wide(1, callsAt) >= wide(callsAt + 1);
    const says = (
      <>
        <span className="table-slug">{day.date ? formatExcelDate(day.date, "ddd, mmm d") || day.date : "No date"}</span>
        <span className="table-scene-meta">{[timed && (own.length > 0 ? `${formatClock(project, start)} to ${formatClock(project, end)}` : `Call ${formatClock(project, start)}`), countText(own, levels), !called && cast.map((one) => one.name).join(", ")].filter(Boolean).join(" · ")}</span>
      </>
    );
    return (
      <DayHead project={project} day={day} selected={selectedDay === day} onContextMenu={(e) => dayMenu(e, day)}>
        <th className="pin" scope="row">
          <button
            type="button"
            className="table-fold"
            aria-label={`${isFolded ? "Open" : "Fold"} ${dayName(project, day)}`}
            onClick={(e) => (e.stopPropagation(), setFoldedDays(isFolded ? folded.filter((id) => id !== day.id) : [...folded, day.id]))}
          >
            <Fold size={13} strokeWidth={1.75} />
          </button>
          {dayName(project, day)}
        </th>
        {before > 0 && <td colSpan={before}>{saysBefore && says}</td>}
        {called && (
          // A name is not the day: its menu has Delete day in it.
          <td className="day-calls" onContextMenu={(e) => (e.preventDefault(), e.stopPropagation())}>
            <span className="day-people">
              {cast.map(({ name, call, own }) => (
                <span key={name} title={`${name}, ${formatClock(project, clockMinutes(call))}`}>
                  <span>{name}</span>
                  <span className={own ? undefined : "table-scene-meta"}>{formatClock(project, clockMinutes(call))}</span>
                </span>
              ))}
            </span>
          </td>
        )}
        {after > 0 && <td colSpan={after}>{!saysBefore && says}</td>}
      </DayHead>
    );
  };

  /** The end of an open day: when it is done and how long it was. */
  const wrapRow = ({ day, rows: own, end, shooting }: DayPlan) => (
    <tr className="day-wrap" onContextMenu={(e) => dayMenu(e, day)}>
      {own.length > 0 && timed && <td className="pin">{formatClock(project, end)}</td>}
      <td colSpan={columns.length - (own.length > 0 && timed ? 1 : 0)}>
        {own.length === 0 ? (
          <span className="table-scene-meta">Drag setups here from the list, or pick this day in Properties.</span>
        ) : (
          timed && (
            <>
              <span className="table-slug">Wrap</span>
              <span className="table-scene-meta">
                {formatMinutes(shooting)} of shooting, {formatMinutes(end - clockMinutes(day.call ?? DAY_START))} in all
              </span>
            </>
          )
        )}
        <button type="button" className="table-foot-link day-add" onClick={() => addBlock(day)}>
          <Plus size={12} strokeWidth={2} /> Time block
        </button>
        {!hasLunch(day) && (
          <button type="button" className="table-foot-link day-add" title="At the usual time in Settings, Shoot days" onClick={() => commands.addLunch(day.id)}>
            <Plus size={12} strokeWidth={2} /> Lunch
          </button>
        )}
      </td>
    </tr>
  );

  if (plans.length === 0)
    return (
      <div className="shot-table">
        <div className="shot-table-bar">
          <TableSwitch />
        </div>
        <div className="pdf-viewer">
          <div className="pdf-placeholder-inner">
            <p className="pdf-placeholder-title">No days yet</p>
            <p>Add a day, then drag scenes, setups or shots onto it from the Outliner.</p>
            <div className="pdf-placeholder-actions">
              <button type="button" onClick={commands.newDay}>
                Add a day
              </button>
            </div>
          </div>
        </div>
      </div>
    );

  const [up, down] = [movePicked(-1), movePicked(1)];
  const allFolded = plans.length > 0 && plans.every(({ day }) => folded.includes(day.id));
  const foldDays = allFolded ? "Open all days" : "Fold all days";
  const shooting = plans.reduce((sum, plan) => sum + plan.shooting, 0);

  return (
    <div className="shot-table schedule-table">
      <div className="shot-table-bar" role="toolbar" aria-label="Schedule">
        <TableSwitch />
        <span className="shot-table-spacer" />
        <button type="button" className="tool-btn icon" title={foldDays} aria-label={foldDays} disabled={plans.length === 0} onClick={() => setFoldedDays(allFolded ? [] : plans.map(({ day }) => day.id))}>
          {allFolded ? <ChevronsUpDown size={15} strokeWidth={1.75} /> : <ChevronsDownUp size={15} strokeWidth={1.75} />}
        </button>
        <button type="button" className="tool-btn icon" title="Move up" aria-label="Move up" disabled={!up} onClick={() => up && step(up)}>
          <ArrowUp size={15} strokeWidth={1.75} />
        </button>
        <button type="button" className="tool-btn icon" title="Move down" aria-label="Move down" disabled={!down} onClick={() => down && step(down)}>
          <ArrowDown size={15} strokeWidth={1.75} />
        </button>
        <ShowMenu list="schedule" />
        <ColumnsMenu columns={all.filter((c) => !dayColumnFixed(c.id))} isShown={isShown} onShow={setShown} count={columns.length} />
        <button type="button" className="tool-btn" onClick={commands.newDay}>
          <Plus size={13} strokeWidth={2} /> Day
        </button>
        <button type="button" className="tool-btn" title="Sets time aside after what is selected, for lunch or a company move" onClick={addBlockHere}>
          <Plus size={13} strokeWidth={2} /> Time block
        </button>
      </div>

      <div className="shot-table-scroll" aria-label="Schedule" {...gridProps} onKeyDown={onKeyDown}>
        <table style={{ width: `${columns.reduce((n, c) => n + widthOf(c), 0)}rem`, zoom, "--people": people } as CSSProperties}>
          <colgroup>
            {columns.map((c) => (
              <col key={c.id} style={{ width: `${widthOf(c)}rem` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={c.id} scope="col" {...headProps(c)} title={i === 0 ? undefined : "Drag to move this column"} onContextMenu={(e) => openContextMenu(e, [...headItems(c), ...(dayColumnFixed(c.id) ? [] : ["separator" as const, { label: `Hide column "${c.label}"`, onSelect: () => setShown(c.id, false) }])])}>
                  {c.label}
                  {handle(c)}
                </th>
              ))}
            </tr>
          </thead>
          {plans.map((plan) => {
            const does = castTimes(plan, casts.get(plan.day.id)!, timed);
            return (
              <DayBody key={plan.day.id} day={plan.day}>
                {headRow(plan)}
                {!folded.includes(plan.day.id) && (
                  <>
                    {treeOf(plan).flatMap((part) => withRows(part).map((row) => itemRow(plan, row, does(row), part.rows && part.scene)))}
                    {wrapRow(plan)}
                  </>
                )}
              </DayBody>
            );
          })}
        </table>
      </div>

      {hints && <p className="script-hint">Click a row to select it, or drag it to another time or day. Right-click to add something there.{hasCalls && " Double-click under a name to change who is needed."}</p>}
      <div className="shot-table-foot">
        <span>{[plural(plans.length, "day"), countText(plans.flatMap((plan) => plan.rows), levels)].filter(Boolean).join(" · ")}</span>
        <TableZoom />
        <span>{timed && shooting > 0 ? `${formatMinutes(shooting)} of shooting` : ""}</span>
      </div>
    </div>
  );
}

/** A row that stands for shots, which can be picked with others. */
const isShots = (row: DayRow) => !row.rows && !row.block && row.shots.length > 0;

/** A row that opens to show others. */
const holdsRows = (row: DayRow) => !row.closed && (row.rows ? row.rows.length > 0 : !!row.setup && row.shots.length > 0);

/** The color of a scene's or setup's row. */
const colorOf = (project: Project, { scene, setup }: DayRow) => (setup ? setupColor(project, scene!, setup) : sceneColor(project, scene!));

/** How wide, in rem, a column has to be for its names. In a narrower one there are only icons. */
const NAMES_FIT = { status: 6, priority: 7.5 };

/** Cells drawn as more than text. */
function cellOf(project: Project, row: DayRow, column: DayColumn, width: number): ReactNode {
  if (row.block) return column.id === "description" && !row.block.reason ? <span className="table-scene-meta">{blockName(row.block)}</span> : undefined;
  if (column.id === "setup") {
    const [shot] = row.shots;
    const name = column.read(project, row.scene!, row).text;
    if (row.rows || row.setup)
      return (
        <>
          <UnitTag kind={row.rows ? "scene" : "setup"} color={colorOf(project, row)} />
          <b>{name}</b>
        </>
      );
    return (
      <>
        <UnitTag kind="shot" color={shot!.color} />
        {name}
      </>
    );
  }
  if (column.cycles === "status" || column.cycles === "priority") {
    const { text } = column.read(project, row.scene!, row);
    if (!text) return undefined;
    const named = width >= NAMES_FIT[column.cycles];
    return (
      <span className="cell-dropdown" title={named ? undefined : text}>
        {text === MIXED ? (
          <span className="table-scene-meta">{named ? text : <Minus size={12} strokeWidth={2} />}</span>
        ) : (
          <ChoiceMark field={column.cycles} value={row.shots[0]![column.cycles]} label={text} named={named} />
        )}
        <ChevronDown size={12} strokeWidth={1.75} aria-hidden="true" />
      </span>
    );
  }
  if (column.cycles === "check" && !row.rows && row.shots.length > 0) {
    const { text } = column.read(project, row.scene!, row);
    return text === MIXED ? <span className="table-scene-meta">{text}</span> : <CheckCell text={text} />;
  }
  return column.id === "description" ? looseText(row) || undefined : undefined;
}

type CastBarsProps = { cast: CastCall[]; does: CastTime[]; /** The row has no shots to be in. */ fixed: boolean; onToggle: (name: string, needed: boolean) => void };

/** A bar for each of the day's cast: bright while they are in a shot, gray while they wait. A double-click puts them in the row's shots, or takes them out. */
function CastBars({ cast, does, fixed, onToggle }: CastBarsProps) {
  return (
    <span className="day-people">
      {cast.map(({ name }, i) => (
        <span
          key={name}
          className={[does[i] && `cast-${does[i]}`, !fixed && "cast-set"].filter(Boolean).join(" ")}
          title={fixed ? does[i] && `${name} waits` : `${name} is ${does[i] === "in" ? "" : "not "}needed. Double-click to change.`}
          onDoubleClick={fixed ? undefined : () => onToggle(name, does[i] !== "in")}
        />
      ))}
    </span>
  );
}

/** What a Status or Priority cell offers. Nothing in rows without shots of their own. */
function choiceItems(project: Project, row: DayRow, column: DayColumn, onPick: (label: string) => void): ContextMenuItem[] {
  if ((column.cycles !== "status" && column.cycles !== "priority") || row.rows || row.shots.length === 0) return [];
  const { text } = column.read(project, row.scene!, row);
  return choiceEntries(column.cycles, project.settings.lists).map(({ label }) => ({ label, checked: label === text, onSelect: () => onPick(label) }));
}

/* ---------- what is dragged, and where to ---------- */

function DayBody({ day, children }: { day: ShootDay; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `on:${day.id}`, data: { type: "day", id: day.id } satisfies DropPlace });
  return (
    <tbody ref={setNodeRef} className={isOver ? "is-over" : undefined}>
      {children}
    </tbody>
  );
}

function DayHead({ project, day, selected, onContextMenu, children }: { project: Project; day: ShootDay; selected: boolean; onContextMenu: (e: MouseEvent) => void; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: day.id, data: { type: "day", id: day.id, label: dayTitle(project, day) } satisfies Dragged });
  return (
    <tr
      ref={setNodeRef}
      className={["table-scene", selected && "selected", isDragging && "is-dragging"].filter(Boolean).join(" ")}
      onClick={() => session().select("day", day.id)}
      onContextMenu={onContextMenu}
      {...listeners}
    >
      {children}
    </tr>
  );
}

type ItemRowProps = { project: Project; row: DayRow; /** The scene whose row it is in, or is. */ scene?: Scene; open: boolean; selected: boolean; children: ReactNode };

function ItemRow({ project, row, scene, open, selected, children }: ItemRowProps) {
  const drag = useDraggable({ id: row.id, data: { type: "items", ids: row.items.map(itemId), label: rowName(project, row), asScene: !!row.rows } satisfies Dragged });
  const drop = useDroppable({ id: row.id, data: { type: "row", id: row.id, open } satisfies DropPlace });
  const [setDrag, setDrop] = [drag.setNodeRef, drop.setNodeRef];
  const ref = useCallback((el: HTMLElement | null) => (setDrag(el), setDrop(el)), [setDrag, setDrop]);
  // A line shows which side of the row it will land on.
  const from = drop.isOver ? (drop.active?.data.current as Dragged | undefined) : undefined;
  const first = itemId(row.items[0]!);
  const side = from?.type === "items" && (from.listed || !from.ids.includes(first)) ? (!from.listed && !open && isBefore(project, from.ids[0]!, first) ? "drop-below" : "drop-above") : "";
  const setup = row.setup ? row : row.flat ? undefined : row.parent;
  const colors = { ...(scene && { "--scene": sceneColor(project, scene) }), ...(setup && { "--unit": colorOf(project, setup) }) };
  const kind = row.rows ? "is-scene" : row.setup ? "is-setup" : row.parent && !row.flat ? "in-setup" : row.block && "is-block";
  return (
    <tr
      ref={ref}
      style={colors as CSSProperties}
      className={["table-shot", scene && "in-scene", kind, selected && "selected", row.shots.length > 0 && row.shots.every((shot) => shot.status === "cut") && "is-cut", side, drag.isDragging && "is-dragging"].filter(Boolean).join(" ")}
      {...drag.listeners}
    >
      {children}
    </tr>
  );
}
