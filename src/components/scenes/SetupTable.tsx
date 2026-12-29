/*
 * The setups as a table, in place of the shots: under their scenes in script
 * order, or as one list in the order they will be shot.
 */
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Columns3, Plus, Search } from "lucide-react";
import { useMemo } from "react";
import * as commands from "../../commands";
import { setupColor } from "../../model/colors";
import type { Edit } from "../../model/edits";
import { sceneNumber } from "../../model/numbering";
import { moveInShooting, setupsInShooting } from "../../model/schedule";
import { findSetup, linkShot, moveInScene, sceneMinutes, setupMinutes, setupOf, setupsInScript, type FoundSetup } from "../../model/setups";
import { setupColumnFixed, setupColumns, setupColumnUsual, type SetupColumn } from "../../model/setupTable";
import { shotIdLabel } from "../../model/shotList";
import { formatMinutes, orderColumns, pasteRows } from "../../model/shotTable";
import type { Project, Scene, Setup } from "../../model/types";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { setupLinks } from "../boardMenus";
import { openContextMenu, openMenuAt, type ContextMenuItem } from "../ContextMenu";
import { GridCell, TableSwitch, TableZoom, useColumnHeads, useColumnOrder } from "./GridParts";
import { useGridCells } from "./useGridCells";

const session = () => useSessionStore.getState();
const step = commands.applyLinking;
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A scene's shots, ticked when they are in the setup. */
function shotsMenu(project: Project, scene: Scene, setup: Setup): ContextMenuItem[] {
  const sceneIndex = project.scenes.indexOf(scene);
  return [
    ...scene.shots.map((shot, i) => {
      const now = setupOf(scene, shot);
      const name = [shotIdLabel(project, sceneIndex, i), shot.type, shot.subject].filter(Boolean).join(" ");
      return {
        label: now && now !== setup ? `${name}  ·  in ${now.name}` : name,
        checked: now === setup,
        onSelect: () => step(linkShot(shot.id, now === setup ? undefined : setup.id)),
      };
    }),
    ...(scene.shots.length > 0 ? ["separator" as const] : []),
    { label: "New shot", checked: false, onSelect: () => commands.newShotInSetup(setup.id) },
  ];
}

export function SetupTable() {
  const project = useProjectStore((s) => s.project);
  const selection = useSessionStore((s) => s.selection);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const search = useSessionStore((s) => s.tableSearch);
  const setSearch = useSessionStore((s) => s.setTableSearch);
  const order = useSessionStore((s) => s.setupOrder);
  const setOrder = useSessionStore((s) => s.setSetupOrder);
  const shown = usePrefsStore((s) => s.setupColumnsShown);
  const setShown = usePrefsStore((s) => s.setSetupColumnShown);
  const zoom = usePrefsStore((s) => s.tableZoom);
  const columnOrder = useColumnOrder("setups");

  const shooting = order === "shooting";
  const all = useMemo(() => orderColumns(setupColumns(project, shooting), columnOrder), [project, shooting, columnOrder]);
  const isShown = (c: SetupColumn) => setupColumnFixed(c.id) || (shown[c.id] ?? setupColumnUsual(c.id));
  const columns = all.filter(isShown);
  const { widthOf, handle, headProps, headItems } = useColumnHeads("setups", all, columns);
  const needle = search.trim().toLowerCase();
  const matches = ({ scene, setup }: FoundSetup) => !needle || columns.some((c) => c.read(project, scene, setup).text.toLowerCase().includes(needle));

  /** Whether an edit would do anything: the last setup of the last day can't be shot later. */
  const changes = (edit: Edit) => edit(project) !== project;

  const setups = (shooting ? setupsInShooting(project) : setupsInScript(project)).filter(matches);
  const selectedId = selection?.kind === "setup" ? selection.ids[0] : undefined;
  const selectedScene = selection?.kind === "scene" ? selection.ids[0] : undefined;
  const isFolded = (scene: Scene) => !shooting && !needle && !!collapsed[scene.id];

  const { active, activate, startEdit, gridProps, cellProps } = useGridCells<Setup>({
    project,
    rowIds: setups.filter((f) => !isFolded(f.scene)).map((f) => f.setup.id),
    columns,
    find: (id) => {
      const found = findSetup(project, id);
      return found ? { scene: found.scene, row: found.setup } : undefined;
    },
    select: (id) => id !== selectedId && session().select("setup", id),
    step,
    paste: (block, at) => pasteRows(block, setups.map((f) => f.setup.id), columns, at, (p, id) => findSetup(p, id)?.setup),
    openMenu: (cell, x, y) => {
      const found = cell.columnId === "shots" ? findSetup(project, cell.rowId) : null;
      if (found) openMenuAt(x, y, shotsMenu(project, found.scene, found.setup));
      return !!found;
    },
  });

  /** Where a new setup goes: the scene in use, else the last one. */
  const targetScene =
    project.scenes.find((s) => s.id === (selectedScene ?? findSetup(project, selectedId)?.scene.id)) ??
    project.scenes.find((s) => selection?.kind === "shot" && s.shots.some((shot) => shot.id === selection.ids[0])) ??
    project.scenes[project.scenes.length - 1];

  const addSetup = (scene: Scene | undefined) => {
    const id = scene && commands.newSetup(scene.id);
    if (!id) return;
    session().setSceneCollapsed(scene.id, false);
    session().select("setup", id);
  };

  const hideItem = (column: SetupColumn): ContextMenuItem[] => (setupColumnFixed(column.id) ? [] : [{ label: `Hide column "${column.label}"`, onSelect: () => setShown(column.id, false) }]);

  const rowMenu = (e: React.MouseEvent, { scene, setup }: FoundSetup, column: SetupColumn) => {
    activate({ rowId: setup.id, columnId: column.id });
    const place = setupsInShooting(project).findIndex((f) => f.setup.id === setup.id);
    const moveBy = (by: -1 | 1) => (shooting ? moveInShooting(setup.id, place + by) : moveInScene(setup.id, by));
    openContextMenu(e, [
      { label: "Shots", sub: shotsMenu(project, scene, setup) },
      ...setupLinks(project, scene, setup.id),
      "separator",
      { label: "Move up", disabled: !changes(moveBy(-1)), onSelect: () => step(moveBy(-1)) },
      { label: "Move down", disabled: !changes(moveBy(1)), onSelect: () => step(moveBy(1)) },
      "separator",
      ...hideItem(column),
      { label: "Duplicate setup", onSelect: () => commands.copySetup(setup.id) },
      { label: "Delete setup", danger: true, onSelect: () => void commands.removeSetup(setup.id) },
    ]);
  };

  const row = (found: FoundSetup, index: number) => {
    const { scene, setup } = found;
    return (
      <tr key={setup.id} className={`table-shot${setup.id === selectedId ? " selected" : ""}`}>
        {columns.map((column, i) => {
          const cell = { rowId: setup.id, columnId: column.id };
          const value = column.read(project, scene, setup);
          return (
            <GridCell
              key={column.id}
              id={`${setup.id}:${column.id}`}
              column={column}
              value={value}
              pinned={i === 0}
              {...cellProps(cell)}
              onClick={() => activate(cell)}
              onDoubleClick={() => startEdit(cell)}
              onContextMenu={(e) => rowMenu(e, found, column)}
            >
              {column.id === "place" ? (
                <span className="table-place">
                  {value.text}
                  <span className="table-place-moves">
                    <button type="button" aria-label={`Shoot ${setup.name} earlier`} title="Shoot earlier" disabled={!!needle || !changes(moveInShooting(setup.id, index - 1))} onClick={() => step(moveInShooting(setup.id, index - 1))}>
                      <ArrowUp size={12} strokeWidth={2} />
                    </button>
                    <button type="button" aria-label={`Shoot ${setup.name} later`} title="Shoot later" disabled={!!needle || !changes(moveInShooting(setup.id, index + 1))} onClick={() => step(moveInShooting(setup.id, index + 1))}>
                      <ArrowDown size={12} strokeWidth={2} />
                    </button>
                  </span>
                </span>
              ) : column.id === "setup" ? (
                <>
                  <span className="table-dot" style={{ background: setupColor(project, scene, setup) }} />
                  {value.text}
                </>
              ) : undefined}
            </GridCell>
          );
        })}
      </tr>
    );
  };

  /** A scene's heading row, with what is still without a setup. */
  const sceneRow = (scene: Scene, sceneIndex: number, count: number) => {
    const folded = isFolded(scene);
    const Fold = folded ? ChevronRight : ChevronDown;
    const number = sceneNumber(project, sceneIndex);
    const minutes = sceneMinutes(scene);
    const loose = scene.shots.filter((shot) => !setupOf(scene, shot));
    const { indicator, location, time } = scene.heading;
    return (
      <tr key={scene.id} className={`table-scene${selectedScene === scene.id ? " selected" : ""}`}>
        <th className="pin" scope="row">
          <button type="button" className="table-fold" aria-label={`${folded ? "Expand" : "Collapse"} scene ${number}`} onClick={() => session().setSceneCollapsed(scene.id, !folded)}>
            <Fold size={13} strokeWidth={1.75} />
          </button>
          {number}
        </th>
        <td
          colSpan={columns.length - 1}
          onClick={() => session().select("scene", scene.id)}
          onContextMenu={(e) => openContextMenu(e, [{ label: "New setup here", onSelect: () => addSetup(scene) }])}
        >
          <span className="table-slug">
            {[indicator, location].filter(Boolean).join(" ")}
            {time ? ` - ${time}` : ""}
          </span>
          <span className="table-scene-meta">
            {[plural(count, "setup"), minutes ? `Est. ${formatMinutes(minutes)}` : ""].filter(Boolean).join(" · ")}
            {loose.length > 0 && (
              <>
                {" · "}
                <button
                  type="button"
                  className="table-foot-link"
                  title="Select these shots, to put them in a setup in Properties"
                  onClick={(e) => {
                    e.stopPropagation();
                    session().selectMany("shot", loose.map((shot) => shot.id));
                  }}
                >
                  {plural(loose.length, "shot")} without a setup
                </button>
              </>
            )}
          </span>
        </td>
      </tr>
    );
  };

  const total = setupsInScript(project).length;
  const untimed = setupsInScript(project).filter((f) => !setupMinutes(f.scene, f.setup)).length;
  const minutes = project.scenes.reduce((n, scene) => n + sceneMinutes(scene), 0);

  return (
    <div className="shot-table">
      <div className="shot-table-bar">
        <TableSwitch />
        <label className="scene-search">
          <Search size={14} strokeWidth={1.75} aria-hidden="true" />
          <input placeholder="Search setups" aria-label="Search setups" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSearch("")} />
        </label>
        <label className="table-group" title="List setups under their scenes, or in the order they will be shot">
          <select aria-label="Order of setups" value={order} onChange={(e) => setOrder(e.target.value as "script" | "shooting")}>
            <option value="script">Script order</option>
            <option value="shooting">Shooting order</option>
          </select>
        </label>
        <span className="shot-table-spacer" />
        <Dropdown.Root modal={false}>
          <Dropdown.Trigger className="tool-btn">
            <Columns3 size={14} strokeWidth={1.75} /> Columns · {columns.length}
          </Dropdown.Trigger>
          <Dropdown.Portal>
            <Dropdown.Content className="menu" align="end" sideOffset={4}>
              {all.filter((c) => !setupColumnFixed(c.id)).map((c) => (
                <Dropdown.CheckboxItem key={c.id} className="menu-item" checked={isShown(c)} onSelect={(e) => e.preventDefault()} onCheckedChange={(on) => setShown(c.id, on)}>
                  <span className="menu-mark">{isShown(c) ? "✓" : ""}</span>
                  <span className="menu-text">{c.label}</span>
                </Dropdown.CheckboxItem>
              ))}
            </Dropdown.Content>
          </Dropdown.Portal>
        </Dropdown.Root>
        <button type="button" className="tool-btn" disabled={!targetScene} onClick={() => addSetup(targetScene)}>
          <Plus size={13} strokeWidth={2} /> Setup
        </button>
      </div>

      <div className="shot-table-scroll" aria-label="Setups" {...gridProps}>
        <table style={{ width: `${columns.reduce((n, c) => n + widthOf(c), 0)}rem`, zoom }}>
          <colgroup>
            {columns.map((c) => (
              <col key={c.id} style={{ width: `${widthOf(c)}rem` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.id} scope="col" {...headProps(c)} title={c === columns[0] ? undefined : "Drag to move this column"} onContextMenu={(e) => openContextMenu(e, [...headItems(c), ...(setupColumnFixed(c.id) ? [] : ["separator" as const]), ...hideItem(c)])}>
                  {c.label}
                  {handle(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shooting
              ? setups.map(row)
              : project.scenes.map((scene, sceneIndex) => {
                  const own = setups.filter((f) => f.scene === scene);
                  if (needle && own.length === 0) return null;
                  return [sceneRow(scene, sceneIndex, scene.setups?.length ?? 0), ...(isFolded(scene) ? [] : own.map(row))];
                })}
          </tbody>
        </table>
        {project.scenes.length === 0 ? (
          <p className="scene-list-empty">No scenes yet. Add a scene in the Shots table, then plan its setups here.</p>
        ) : (
          total === 0 && <p className="scene-list-empty">No setups yet. A setup is one camera and lighting position that several shots can share. Pick a scene and press Setup.</p>
        )}
      </div>

      <div className="shot-table-foot">
        <span>
          {plural(total, "setup")}
          {needle && setups.length < total ? ` · ${total - setups.length} hidden by search` : ""}
          {untimed > 0 && columns.some((c) => c.id === "start") ? ` · ${untimed} without a time, counted as none` : ""}
          {active?.columnId === "shots" ? " · Enter or double-click picks the shots" : ""}
        </span>
        <TableZoom />
        <span>{minutes ? `Est. ${formatMinutes(minutes)}` : ""}</span>
      </div>
    </div>
  );
}
