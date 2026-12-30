/*
 * The Outliner: each scene with its setups, their shots in them, and its loose
 * shots. It is the same list on every tab. The Setups tab can add setups from
 * it, the schedule takes rows from it, and the script can hide them.
 */
import { useDroppable } from "@dnd-kit/core";
import { Plus } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import * as commands from "../../commands";
import { confirm } from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import * as edits from "../../model/edits";
import { findFrame } from "../../model/frames";
import type { Level } from "../../model/levels";
import { listOutline, type Outline } from "../../model/outline";
import { choiceEntries, choiceLabel } from "../../model/registry";
import { whichDays } from "../../model/schedule";
import { findSetup, setupOf } from "../../model/setups";
import { fieldOn } from "../../model/shotFields";
import { lineCountsByShot, nextPriority, nextStatus, type ListedShot } from "../../model/shotList";
import type { Project, Scene, Shot } from "../../model/types";
import { openFrameId, openSetupId, shownTab } from "../../stores/drawing";
import { usePrefsStore } from "../../stores/prefsStore";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { onSchedule, useSessionStore } from "../../stores/sessionStore";
import { boardLinks, setupLinks } from "../boardMenus";
import { openContextMenu, type ContextMenuItem } from "../ContextMenu";
import { Segmented } from "../properties/parts";
import type { DropPlace } from "../schedule/ScheduleDrag";
import { KeepPlace } from "./KeepPlace";
import { ListDrag, Sorted } from "./ListDrag";
import { ListTools } from "./ListTools";
import { NewSetupMenu } from "./NewSetupMenu";
import { SceneBlock, SceneShots, ShotGroup, ShotRow } from "./rows";
import { SetupBlock } from "./SetupBlock";
import { setupMenu } from "./setupMenu";
import { useLevels, useOutlinerSetups } from "./ShowMenu";

/** One deliberate action is one undo step, however quickly the next one follows. */
function step(edit: edits.Edit) {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** What the list does besides, on the tab in front. */
type Where = "script" | "setups" | "storyboards" | "schedule";

/** What the rows ask of the list. It is always the latest, though a scene is drawn again only when it changes. */
type Act = {
  selectShot: (shot: Shot, keys?: { shift: boolean; toggle: boolean }) => void;
  deleteScene: (scene: Scene, number: string) => Promise<void>;
};

type SceneGroupProps = {
  listed: Outline;
  project: Project;
  where: Where;
  levels: Level[];
  /** Only what is on no day is listed, so that isn't said of each. */
  unplaced: boolean;
  /** The scene and its setups that are folded. */
  folded: string[];
  /** The scene, setups and shots that are selected. */
  picked: string[];
  dragDisabled: boolean;
  act: RefObject<Act>;
};

const sameShots = (a: ListedShot[], b: ListedShot[]) => a.length === b.length && a.every((item, i) => item.shot === b[i]!.shot && item.id === b[i]!.id);

const sameGroup = (a: SceneGroupProps, b: SceneGroupProps) =>
  a.listed.scene === b.listed.scene &&
  a.listed.number === b.listed.number &&
  sameShots(a.listed.shots, b.listed.shots) &&
  a.listed.setups.length === b.listed.setups.length &&
  a.listed.items.join() === b.listed.items.join() &&
  a.project.settings === b.project.settings &&
  a.where === b.where &&
  a.levels === b.levels &&
  a.unplaced === b.unplaced &&
  (a.where !== "schedule" || a.project.days === b.project.days) &&
  a.folded.join() === b.folded.join() &&
  a.picked.join() === b.picked.join() &&
  a.dragDisabled === b.dragDisabled;

/** Adds a setup to a scene, and opens it. */
function addSetup(sceneId: string, shotIds?: string[]) {
  const id = commands.newSetup(sceneId, shotIds);
  if (!id) return;
  useSessionStore.getState().setSceneCollapsed(sceneId, false);
  useSessionStore.getState().select("setup", id);
}

/** Shots without a setup go in a new one, or in one the scene has. */
function placeLoose(e: MouseEvent, scene: Scene, shotIds: string[]) {
  if (!scene.setups?.length) return addSetup(scene.id, shotIds);
  openContextMenu(e, [
    { label: shotIds.length === 1 ? "New setup with this shot" : "New setup with these shots", onSelect: () => addSetup(scene.id, shotIds) },
    "separator",
    ...scene.setups.map((setup) => ({ label: `Add to ${setup.name}`, onSelect: () => (commands.setShotSetup(shotIds, setup.id), useSessionStore.getState().select("setup", setup.id)) })),
  ]);
}

/** A scene and what is in it. Only the scenes that changed are drawn again, so long lists stay quick. */
const SceneGroup = memo(function SceneGroup({ listed, project, where, levels, unplaced, folded, picked, dragDisabled, act }: SceneGroupProps) {
  const session = useSessionStore.getState;
  const { scene, number, setups, loose } = listed;
  const { lists } = project.settings;
  const withShots = levels.includes("shots");
  /** Whether one of its shots, or anything else in it, is selected. */
  const holdsPicked = [...setups.map(({ setup }) => setup.id), ...listed.shots.map(({ shot }) => shot.id)].some((id) => picked.includes(id));
  const days = (ids: string[]) => (where !== "schedule" ? undefined : unplaced ? "" : whichDays(project, ids));

  const shotRow = (item: ListedShot, setupId?: string) => (
    <ShotRow
      key={item.shot.id}
      item={item}
      sceneId={scene.id}
      setupId={setupId}
      project={project}
      selected={picked.includes(item.shot.id)}
      dragDisabled={dragDisabled}
      days={days([item.shot.id])}
      eye={where === "script"}
      onSelect={(keys) => act.current.selectShot(item.shot, keys)}
      onPatch={(patch) =>
        step(
          edits.updateShot(item.shot.id, (shot) => {
            const next = { ...shot, ...patch };
            for (const key of Object.keys(patch) as (keyof Shot)[]) {
              if (next[key] === undefined) delete next[key];
            }
            return next;
          })
        )
      }
      onCycleStatus={() => step(edits.updateShot(item.shot.id, (shot) => ({ ...shot, status: nextStatus(shot.status, lists) })))}
      onCyclePriority={() => step(edits.updateShot(item.shot.id, (shot) => ({ ...shot, priority: nextPriority(shot.priority, lists) })))}
    />
  );

  const inIt = (
    <>
      <Sorted ids={setups.map(({ setup }) => setup.id)}>
        {setups.map((one) => {
          const { id } = one.setup;
          const shut = !withShots || folded.includes(id);
          return (
            <SetupBlock
              key={id}
              listed={one}
              scene={scene}
              project={project}
              folded={shut}
              fixed={!withShots}
              // While it is folded, it stands for the shots in it.
              selected={picked.includes(id) || (shut && one.shots.some(({ shot }) => picked.includes(shot.id)))}
              dragDisabled={dragDisabled}
              days={days(one.items)}
            >
              {one.shots.map((item) => shotRow(item, id))}
            </SetupBlock>
          );
        })}
      </Sorted>
      {where === "setups" && levels.includes("setups") && loose.length > 0 && (
        <button type="button" className="setup-loose" title={setups.length > 0 ? "Put them in a setup" : "Makes a setup with them"} onClick={(e) => placeLoose(e, scene, loose.map(({ shot }) => shot.id))}>
          <Plus size={14} strokeWidth={1.75} />
          {loose.length === 1 ? "1 shot without a setup" : `${loose.length} shots without a setup`}
        </button>
      )}
      {withShots && <ShotGroup shots={loose}>{loose.map((item) => shotRow(item))}</ShotGroup>}
    </>
  );

  if (!levels.includes("scenes")) return <SceneShots sceneId={scene.id}>{inIt}</SceneShots>;
  const alone = levels.length === 1;
  return (
    <SceneBlock
      listed={listed}
      fixed={alone}
      project={project}
      collapsed={folded.includes(scene.id)}
      // Listed alone, it stands for what is in it.
      selected={picked.includes(scene.id) || (alone && holdsPicked)}
      dragDisabled={dragDisabled}
      onSelect={() => session().select("scene", scene.id)}
      onToggleCollapsed={() => session().setSceneCollapsed(scene.id, !folded.includes(scene.id))}
      onHeading={(patch) => step(edits.updateScene(scene.id, (now) => ({ ...now, heading: { ...now.heading, ...patch } })))}
      onToggleVisible={() => step(edits.updateScene(scene.id, (now) => ({ ...now, visible: !now.visible })))}
      onDelete={() => void act.current.deleteScene(scene, number)}
      adds={where === "setups" ? "setup" : "shot"}
      onAdd={() => (where === "setups" ? addSetup(scene.id) : commands.newShot(scene.id))}
      days={days(listed.items)}
      eye={where === "script"}
    >
      {inIt}
    </SceneBlock>
  );
}, sameGroup);

/** Rows that give several shots a status or priority. */
function choiceMenu(project: Project, field: "status" | "priority", shotIds: string[]): ContextMenuItem[] {
  if (!fieldOn(project, field)) return [];
  const { lists } = project.settings;
  const now = new Set(shotIds.map((id) => edits.findShot(project, id)?.shot[field]));
  const set = (value: string) => step((p) => shotIds.reduce((next, id) => edits.updateShot(id, (shot) => ({ ...shot, [field]: value }))(next), p));
  return [
    {
      label: field === "status" ? "Status" : "Priority",
      sub: choiceEntries(field, lists).map(({ key }) => ({ label: choiceLabel(field, key, lists), checked: now.size === 1 && now.has(key), onSelect: () => set(key) })),
    },
  ];
}

/** Right-click on one of several picked shots: only what works on all of them. */
function shotsMenu(e: MouseEvent, project: Project, shotIds: string[]) {
  const setups = fieldOn(project, "setup") ? setupMenu(project, shotIds) : [];
  openContextMenu(e, [
    { heading: plural(shotIds.length, "shot") },
    { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
    { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
    { label: "Duplicate", shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
    "separator",
    ...choiceMenu(project, "status", shotIds),
    ...choiceMenu(project, "priority", shotIds),
    ...(setups.length > 0 ? [{ label: "Setup", sub: setups }] : []),
    { label: "Hide on the script", shortcut: keysFor("hideShot"), onSelect: commands.hideSelectedShot },
    "separator",
    { label: "Delete shots", shortcut: "Del", danger: true, onSelect: commands.deleteSelection },
  ]);
}

/** Right-click on a row: selects it, unless it is one of several picked, then offers what can be done. */
function rowMenu(e: MouseEvent) {
  const row = (e.target as Element).closest<HTMLElement>("[data-shot-id], [data-setup-id], [data-scene-id]");
  if (!row) return;
  const { project } = useProjectStore.getState();
  const session = useSessionStore.getState();
  const { shotId, setupId, sceneId } = row.dataset;

  if (setupId) {
    const found = findSetup(project, setupId);
    if (!found) return;
    session.select("setup", setupId);
    return openContextMenu(e, [
      { label: "New shot in this setup", onSelect: () => commands.newShotInSetup(setupId) },
      { label: "Duplicate setup", shortcut: keysFor("duplicate"), onSelect: () => commands.copySetup(setupId) },
      "separator",
      ...(session.tab === "setups" ? [] : [{ label: `Show setup ${found.setup.name}`, onSelect: () => commands.showSetup(setupId) }]),
      ...setupLinks(project, found.scene, setupId),
      "separator",
      { label: "Delete setup", shortcut: "Del", danger: true, onSelect: () => void commands.removeSetup(setupId) },
    ]);
  }

  const clip = session.outlineClipboard;
  const canPaste = !!clip && (clip.kind !== "frames" || session.tab === "storyboards");
  const items = (what: "shot" | "scene", show: ContextMenuItem[], visible: boolean, hide: edits.Edit, last: ContextMenuItem[]): ContextMenuItem[] => [
    { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
    { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
    { label: "Paste", shortcut: keysFor("paste"), disabled: !canPaste, onSelect: () => commands.paste() },
    { label: `Duplicate ${what}`, shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
    ...show,
    { label: visible ? `Hide ${what} on the script` : `Show ${what} on the script`, shortcut: visible ? keysFor(what === "shot" ? "hideShot" : "hideScene") : undefined, onSelect: () => step(hide) },
    "separator",
    ...last,
    { label: `Delete ${what}`, shortcut: "Del", danger: true, onSelect: commands.deleteSelection },
  ];

  if (shotId) {
    const { selection } = session;
    if (selection?.kind === "shot" && selection.ids.length > 1 && selection.ids.includes(shotId)) return shotsMenu(e, project, selection.ids);
    session.select("shot", shotId);
    const setups: ContextMenuItem[] = fieldOn(project, "setup") ? [{ label: "Setup", sub: setupMenu(project, [shotId]) }] : [];
    const show: ContextMenuItem[] = [...setups, "separator", { label: "Show on script", onSelect: () => void commands.jumpToShot(shotId) }, ...boardLinks(project, shotId)];
    const visible = edits.findShot(project, shotId)?.shot.visible ?? true;
    openContextMenu(e, items("shot", show, visible, edits.updateShot(shotId, (shot) => ({ ...shot, visible: !shot.visible })), [commands.deleteLinesEntry(shotId)]));
  } else if (sceneId) {
    session.select("scene", sceneId);
    const show: ContextMenuItem[] = ["separator", { label: "Go to scene on script", onSelect: () => void commands.jumpToScene(sceneId) }, { label: "Add coverage…", onSelect: () => commands.openCoverage(sceneId) }];
    const visible = project.scenes.find((scene) => scene.id === sceneId)?.visible ?? true;
    openContextMenu(e, items("scene", show, visible, edits.updateScene(sceneId, (scene) => ({ ...scene, visible: !scene.visible })), []));
  }
}

export function ScenePanel() {
  const project = useProjectStore((s) => s.project);
  const stageTab = useSessionStore((s) => s.tab);
  const schedule = useSessionStore(onSchedule);
  const tab = shownTab(project, stageTab);
  const where: Where = schedule ? "schedule" : tab === "setups" || tab === "storyboards" ? tab : "script";
  const selection = useSessionStore((s) => s.selection);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const planId = useSessionStore((s) => s.planId);
  const session = useSessionStore.getState;
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"all" | "left">("all");
  const listRef = useRef<HTMLDivElement>(null);

  const hasSetups = useOutlinerSetups();
  const levels = useLevels("outliner", hasSetups);
  // Setups that aren't listed leave their shots in shot order, unless the shots aren't listed either.
  const grouped = hasSetups && (levels.includes("setups") || !levels.includes("shots"));
  const unplaced = schedule && show === "left";
  const listed = useMemo(() => listOutline(project, search, { grouped, unplaced }), [project, search, grouped, unplaced]);
  const left = useMemo(() => (schedule ? listOutline(project, "", { unplaced: true }).reduce((sum, { setups, loose }) => sum + setups.length + loose.length, 0) : 0), [project, schedule]);
  const searching = search.trim() !== "";
  const hasRows = listed.some(({ setups, shots }) => levels.includes("scenes") || (levels.includes("setups") && setups.length > 0) || (levels.includes("shots") && shots.length > 0));

  // Dropped here, a row of the schedule comes off its day.
  const { setNodeRef, isOver, active } = useDroppable({ id: "schedule-list", data: { type: "list" } satisfies DropPlace, disabled: !schedule });
  const takesOff = isOver && !(active?.data.current as { listed?: boolean } | undefined)?.listed;

  // A selected line highlights the shot it belongs to, and so does a storyboard frame.
  const selectedId = selection?.ids[0];
  const openFrame = useSessionStore((s) => (tab === "storyboards" ? openFrameId(project, s) : undefined));
  const frameShotId = findFrame(project, selection?.kind === "frame" ? selectedId : openFrame)?.frame.shotId;
  const highlightedShotId =
    selection?.kind === "shot"
      ? selectedId
      : selection?.kind === "mark"
        ? (() => {
            const mark = edits.findMark(project, selectedId);
            return mark ? edits.markShotId(mark) : frameShotId;
          })()
        : selection && selection.kind !== "frame"
          ? undefined
          : frameShotId;
  // On the Setups tab the open setup stands out, unless a shot or scene is selected.
  const openSetup = where === "setups" ? openSetupId(project, planId) : undefined;
  const holdsRows = selection?.kind === "scene" || selection?.kind === "setup" || selection?.kind === "shot";
  const picked = holdsRows ? selection.ids : [highlightedShotId ?? openSetup].filter((id) => id !== undefined);

  // Stepping through the setups keeps the open one in view.
  useEffect(() => {
    if (openSetup) listRef.current?.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
  }, [openSetup]);

  /** Where + Shot puts a new shot: the scene in use, else the last one. */
  const setupInUse = selection?.kind === "setup" ? findSetup(project, selectedId) : null;
  const targetSceneId =
    (selection?.kind === "scene" ? selectedId : (setupInUse?.scene.id ?? edits.findShot(project, highlightedShotId)?.scene.id)) ??
    project.scenes[project.scenes.length - 1]?.id;

  const addShot = () => (setupInUse ? commands.newShotInSetup(setupInUse.setup.id) : targetSceneId && commands.newShot(targetSceneId));

  /**
   * The shot itself: its form is the base that linked lines and notes follow
   * until one of them has its own text. The page moves to its first line, but
   * the line stays unselected so the Line and Note tabs stay hidden.
   */
  const anchorRef = useRef<string | null>(null);
  const selectShot = (shot: Shot, keys?: { shift: boolean; toggle: boolean }) => {
    const current = selection?.kind === "shot" ? selection.ids : highlightedShotId ? [highlightedShotId] : [];
    if (keys?.shift) {
      // A run from the last shot clicked to this one, in list order.
      const order = listed.flatMap((l) => l.shots.map((item) => item.shot.id));
      const from = order.indexOf(anchorRef.current ?? current[current.length - 1] ?? shot.id);
      const to = order.indexOf(shot.id);
      const run = from < 0 ? [shot.id] : order.slice(Math.min(from, to), Math.max(from, to) + 1);
      session().selectMany("shot", keys.toggle ? [...current, ...run] : run);
      return;
    }
    if (keys?.toggle) {
      anchorRef.current = shot.id;
      session().selectMany("shot", current.includes(shot.id) ? current.filter((id) => id !== shot.id) : [...current, shot.id]);
      return;
    }
    anchorRef.current = shot.id;
    // On the Setups tab the plan is the one it is filmed from.
    const setup = where === "setups" ? setupOf(edits.findShot(project, shot.id)!.scene, shot) : undefined;
    if (setup) session().setPlanId(setup.id);
    session().select("shot", shot.id);
    const mark =
      project.marks.find((m) => m.kind === "line" && m.shotId === shot.id) ??
      project.marks.find((m) => m.kind !== "image" && m.shotId === shot.id);
    if (!mark) return;
    session().setViewerPage(mark.page);
    session().setActivePage(mark.page);
  };

  const deleteScene = async (scene: Scene, number: string) => {
    const counts = lineCountsByShot(project);
    const lines = scene.shots.reduce((sum, shot) => sum + (counts.get(shot.id) ?? 0), 0);
    const frames = commands.framesIn([scene]);
    if ((lines > 0 || frames.drawn > 0) && usePrefsStore.getState().confirmDeletes) {
      const its = [plural(scene.shots.length, "shot"), frames.text].filter(Boolean).join(" and ");
      const message = `Delete scene ${number} and its ${its}?${lines > 0 ? ` Its ${plural(lines, "line")} will stay on the script, unlinked.` : ""}`;
      if (!(await confirm(message, "Delete", true))) return;
    }
    if (selection && (selectedId === scene.id || [...scene.shots, ...(scene.setups ?? [])].some(({ id }) => id === selectedId))) {
      session().clearSelection();
    }
    session().setSceneCollapsed(scene.id, false);
    step(edits.deleteScene(scene.id));
  };

  /** For the rows, which keep the handlers they were drawn with. */
  const latest = useRef<Act>(null!);
  latest.current = { selectShot, deleteScene };

  return (
    <ListDrag toDays={schedule} grouped={grouped}>
      <div className="scene-panel outliner">
        <div className="scene-tools">
          <ListTools what="scenes, setups and shots" search={search} onSearch={setSearch} hasSetups={hasSetups} />
          {(where === "script" || where === "storyboards") && (
            <>
              <button type="button" className="tool-btn" onClick={commands.newScene}>
                <Plus size={13} strokeWidth={2} />
                Scene
              </button>
              <button type="button" className="tool-btn" disabled={!targetSceneId} title={targetSceneId ? undefined : "Add a scene first"} onClick={addShot}>
                <Plus size={13} strokeWidth={2} />
                Shot
              </button>
            </>
          )}
          {where === "setups" && (
            <NewSetupMenu className="tool-btn">
              <Plus size={13} strokeWidth={2} />
              Setup
            </NewSetupMenu>
          )}
        </div>
        {schedule && (
          <div className="scene-tools">
            <Segmented
              label="Which to list"
              value={show}
              options={[
                { value: "all", label: "All" },
                { value: "left", label: left > 0 ? `Not on a day · ${left}` : "Not on a day" },
              ]}
              onChange={setShow}
            />
          </div>
        )}

        <div
          ref={(el) => {
            listRef.current = el;
            setNodeRef(el);
          }}
          className={takesOff ? "scene-list is-over" : "scene-list"}
          role="grid"
          aria-label="Scenes, setups and shots"
          onContextMenu={rowMenu}
        >
          {project.scenes.length === 0 && (
            <div className="scene-list-empty">
              <p>No scenes yet. Add a scene, then add its shots.</p>
              <button type="button" className="tool-btn" onClick={commands.newScene}>
                Add a scene
              </button>
              <button type="button" className="tool-btn" onClick={() => session().setImportOpen(true)}>
                Import shot list…
              </button>
              {project.script && (
                <button type="button" className="tool-btn" onClick={() => void commands.detectScenes()}>
                  Detect scenes from script
                </button>
              )}
            </div>
          )}
          {project.scenes.length > 0 && !hasRows && (
            <p className="scene-list-empty">{searching ? `Nothing matches "${search.trim()}".` : unplaced ? (listed.length === 0 ? "Everything is on a day." : `Every ${levels.includes("shots") ? "shot" : "setup"} is on a day.`) : `No ${levels.join(" or ")} yet.`}</p>
          )}
          <Sorted ids={listed.map((l) => l.scene.id)}>
            {listed.map((l) => {
              const own = [l.scene.id, ...l.setups.map(({ setup }) => setup.id)];
              return (
                <SceneGroup
                  key={l.scene.id}
                  listed={l}
                  project={project}
                  where={where}
                  levels={levels}
                  unplaced={unplaced}
                  // While searching, every match is shown.
                  folded={searching ? [] : own.filter((id) => collapsed[id])}
                  picked={[...own, ...l.shots.map(({ shot }) => shot.id)].filter((id) => picked.includes(id))}
                  dragDisabled={searching}
                  act={latest}
                />
              );
            })}
          </Sorted>
        </div>
        <KeepPlace box={listRef} selectedId={highlightedShotId ?? (selection?.kind === "scene" ? selectedId : undefined)} />
      </div>
    </ListDrag>
  );
}
