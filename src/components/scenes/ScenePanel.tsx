import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ChevronsDownUp, ChevronsUpDown, List, Plus, Search, Table2, X } from "lucide-react";
import { memo, useMemo, useRef, useState, type RefObject } from "react";
import * as commands from "../../commands";
import { confirm } from "../../commands";
import { openContextMenu } from "../ContextMenu";
import { boardLinks } from "../boardMenus";
import { outlinerCollisionDetection } from "../../lib/dndCollision";
import { createScene, createShot } from "../../model/defaults";
import * as edits from "../../model/edits";
import { fieldOn } from "../../model/shotFields";
import { lineCountsByShot, listScenes, nextPriority, nextStatus, type ListedScene } from "../../model/shotList";
import type { Project, Scene, Shot } from "../../model/types";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { shownTab } from "../../stores/drawing";
import { usePrefsStore } from "../../stores/prefsStore";
import { useSessionStore } from "../../stores/sessionStore";
import { KeepPlace } from "./KeepPlace";
import { SceneBlock, ShotRow } from "./rows";
import { SetupList } from "./SetupList";
import { SetupTable } from "./SetupTable";
import { setupMenu } from "./setupMenu";
import { ShotTable } from "./ShotTable";
import { keysFor, useShortcutKeys, withKey } from "../../hooks/useShortcutKeys";

// Kept as they are: new ones draw every row again.
const DRAG_AFTER = { activationConstraint: { distance: 6 } };
const BY_KEYS = { coordinateGetter: sortableKeyboardCoordinates };

/** One deliberate action is one undo step, however quickly the next one follows. */
function step(edit: edits.Edit) {
  breakUndoGroup();
  useProjectStore.getState().apply(edit);
  breakUndoGroup();
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** The Scenes panel in list mode: scenes and their shots, editable in place. */
/** List / Table switch in the Scenes panel header. */
export function ScenesViewSwitch() {
  useShortcutKeys(); // redraw when a key changes
  const view = useSessionStore((s) => s.scenesView);
  return (
    <div className="view-switch" role="tablist" aria-label="Scenes view">
      {(["list", "table"] as const).map((v) => (
        <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? "on" : undefined} title={withKey(`${v === "list" ? "List" : "Table"} view`, "scenesView", (k) => `(${k} switches)`)} onClick={() => commands.showScenesView(v)}>
          {v === "list" ? <List size={15} strokeWidth={1.75} /> : <Table2 size={15} strokeWidth={1.75} />}
          {v === "list" ? "List" : "Table"}
        </button>
      ))}
    </div>
  );
}

/** What the rows ask of the list. It is always the latest, though a scene is drawn again only when it changes. */
type Act = {
  selectShot: (shot: Shot, keys?: { shift: boolean; toggle: boolean }) => void;
  deleteScene: (scene: Scene, number: string) => Promise<void>;
};

type SceneGroupProps = {
  listed: ListedScene;
  project: Project;
  collapsed: boolean;
  selected: boolean;
  /** Its selected shots. */
  selectedShots: string[];
  dragDisabled: boolean;
  act: RefObject<Act>;
};

const sameGroup = (a: SceneGroupProps, b: SceneGroupProps) =>
  a.listed.scene === b.listed.scene &&
  a.listed.number === b.listed.number &&
  a.listed.shots.length === b.listed.shots.length &&
  a.listed.shots.every((item, i) => item.shot === b.listed.shots[i]!.shot && item.id === b.listed.shots[i]!.id) &&
  a.project.settings === b.project.settings &&
  a.collapsed === b.collapsed &&
  a.selected === b.selected &&
  a.selectedShots.join() === b.selectedShots.join() &&
  a.dragDisabled === b.dragDisabled;

/** A scene and its shots. Only the scenes that changed are drawn again, so long lists stay quick. */
const SceneGroup = memo(function SceneGroup({ listed, project, collapsed, selected, selectedShots, dragDisabled, act }: SceneGroupProps) {
  const session = useSessionStore.getState;
  const { scene, number, shots } = listed;
  const { lists } = project.settings;
  return (
    <SceneBlock
      listed={listed}
      collapsed={collapsed}
      selected={selected}
      dragDisabled={dragDisabled}
      onSelect={() => session().select("scene", scene.id)}
      onToggleCollapsed={() => session().setSceneCollapsed(scene.id, !collapsed)}
      onHeading={(patch) => step(edits.updateScene(scene.id, (now) => ({ ...now, heading: { ...now.heading, ...patch } })))}
      onToggleVisible={() => step(edits.updateScene(scene.id, (now) => ({ ...now, visible: !now.visible })))}
      onDelete={() => void act.current.deleteScene(scene, number)}
    >
      {shots.map((item) => (
        <ShotRow
          key={item.shot.id}
          item={item}
          sceneId={scene.id}
          project={project}
          selected={selectedShots.includes(item.shot.id)}
          dragDisabled={dragDisabled}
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
      ))}
    </SceneBlock>
  );
}, sameGroup);

export function ScenePanel() {
  const view = useSessionStore((s) => s.scenesView);
  const tableOf = useSessionStore((s) => s.tableOf);
  const stageTab = useSessionStore((s) => s.tab);
  const project = useProjectStore((s) => s.project);
  const tab = shownTab(project, stageTab);
  const selection = useSessionStore((s) => s.selection);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const session = useSessionStore.getState;
  const [search, setSearch] = useState("");
  const [dragLabel, setDragLabel] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const listed = useMemo(() => listScenes(project, search), [project, search]);
  const searching = search.trim() !== "";

  const sensors = useSensors(
    useSensor(PointerSensor, DRAG_AFTER),
    useSensor(KeyboardSensor, BY_KEYS)
  );

  // A selected line highlights the shot it belongs to.
  const selectedId = selection?.ids[0];
  const highlightedShotId =
    selection?.kind === "shot"
      ? selectedId
      : selection?.kind === "mark"
        ? (() => {
            const mark = edits.findMark(project, selectedId);
            return mark ? edits.markShotId(mark) : undefined;
          })()
        : undefined;

  /** Where + Shot puts a new shot: the scene in use, else the last one. */
  const targetSceneId =
    (selection?.kind === "scene" ? selectedId : edits.findShot(project, highlightedShotId)?.scene.id) ??
    project.scenes[project.scenes.length - 1]?.id;

  const addScene = () => {
    const scene = createScene();
    step(edits.addScene(scene));
    session().select("scene", scene.id);
  };

  const addShot = () => {
    if (!targetSceneId) return;
    const shot = createShot(project);
    step(edits.addShot(targetSceneId, shot));
    session().setSceneCollapsed(targetSceneId, false);
    session().select("shot", shot.id);
  };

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
    if (selection && (selectedId === scene.id || scene.shots.some((shot) => shot.id === selectedId))) {
      session().clearSelection();
    }
    session().setSceneCollapsed(scene.id, false);
    step(edits.deleteScene(scene.id));
  };

  /** For the rows, which keep the handlers they were drawn with. */
  const latest = useRef<Act>(null!);
  latest.current = { selectShot, deleteScene };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragLabel(null);
    if (!over || active.id === over.id) return;
    const from = active.data.current;
    const to = over.data.current;
    const activeId = String(active.id);

    if (from?.type === "scene" && to?.type === "scene") {
      const index = project.scenes.findIndex((scene) => scene.id === over.id);
      if (index >= 0) step(edits.moveScene(activeId, index));
      return;
    }
    if (from?.type !== "shot" || (to?.type !== "shot" && to?.type !== "scene-drop")) return;

    const toSceneId = String(to.sceneId);
    const target = project.scenes.find((scene) => scene.id === toSceneId);
    if (!target) return;
    if (to.type === "scene-drop") {
      step(edits.moveShot(activeId, toSceneId, target.shots.filter((shot) => shot.id !== activeId).length));
      return;
    }
    // Within a scene the shot takes the place of the one it was dropped on;
    // coming from another scene it goes in front of it.
    const sameScene = from.sceneId === toSceneId;
    const others = sameScene ? target.shots : target.shots.filter((shot) => shot.id !== activeId);
    const index = others.findIndex((shot) => shot.id === over.id);
    if (index >= 0) step(edits.moveShot(activeId, toSceneId, index));
  };

  const allCollapsed = project.scenes.length > 0 && project.scenes.every((scene) => collapsed[scene.id]);

  if (view === "list" && tab === "setups") return <SetupList />;
  if (view === "table") return tableOf === "setups" && fieldOn(project, "setup") ? <SetupTable /> : <ShotTable />;

  /** Right-click on a scene or shot row: select it, then offer the clipboard actions. */
  function rowMenu(e: React.MouseEvent) {
    const target = e.target as Element;
    const shotId = target.closest("[data-shot-id]")?.getAttribute("data-shot-id");
    const sceneId = shotId ? null : target.closest("[data-scene-id]")?.getAttribute("data-scene-id");
    if (!shotId && !sceneId) return;
    if (shotId) session().select("shot", shotId);
    else if (sceneId) session().select("scene", sceneId);
    const what = shotId ? "shot" : "scene";
    const clip = session().outlineClipboard;
    const hasClip = !!clip && clip.kind !== "frames";
    const visible = shotId ? (edits.findShot(project, shotId)?.shot.visible ?? true) : (project.scenes.find((sc) => sc.id === sceneId)?.visible ?? true);
    openContextMenu(e, [
      { label: "Cut", shortcut: keysFor("cut"), onSelect: commands.cut },
      { label: "Copy", shortcut: keysFor("copy"), onSelect: commands.copy },
      { label: "Paste", shortcut: keysFor("paste"), disabled: !hasClip, onSelect: () => commands.paste() },
      { label: `Duplicate ${what}`, shortcut: keysFor("duplicate"), onSelect: commands.duplicateSelection },
      ...(shotId && fieldOn(project, "setup") ? [{ label: "Setup", sub: setupMenu(project, [shotId]) }] : []),
      "separator",
      shotId
        ? { label: "Show on script", onSelect: () => void commands.jumpToShot(shotId) }
        : { label: "Go to scene on script", onSelect: () => void commands.jumpToScene(sceneId!) },
      ...(shotId ? boardLinks(project, shotId) : []),
      {
        label: visible ? `Hide ${what} on the script` : `Show ${what} on the script`,
        shortcut: visible ? keysFor(shotId ? "hideShot" : "hideScene") : undefined,
        onSelect: () =>
          step(
            shotId
              ? edits.updateShot(shotId, (shot) => ({ ...shot, visible: !shot.visible }))
              : edits.updateScene(sceneId!, (scene) => ({ ...scene, visible: !scene.visible }))
          ),
      },
      "separator",
      { label: `Delete ${what}`, shortcut: "Del", danger: true, onSelect: commands.deleteSelection },
    ]);
  }

  return (
    <div className="scene-panel">
      <div className="scene-tools">
        <label className="scene-search">
          <Search size={14} strokeWidth={1.75} />
          <input
            type="text"
            placeholder="Search"
            aria-label="Search scenes and shots"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setSearch("")}
          />
          {searching && (
            <button type="button" aria-label="Clear search" title="Clear search" onClick={() => setSearch("")}>
              <X size={13} strokeWidth={1.75} />
            </button>
          )}
        </label>
        <button
          type="button"
          className="tool-btn icon"
          title="Collapse all"
          aria-label="Collapse all scenes"
          disabled={allCollapsed}
          onClick={() => session().setCollapsedScenes(project.scenes.map((scene) => scene.id))}
        >
          <ChevronsDownUp size={15} strokeWidth={1.75} />
        </button>
        <button
          type="button"
          className="tool-btn icon"
          title="Expand all"
          aria-label="Expand all scenes"
          disabled={Object.keys(collapsed).length === 0}
          onClick={() => session().setCollapsedScenes([])}
        >
          <ChevronsUpDown size={15} strokeWidth={1.75} />
        </button>
        <button type="button" className="tool-btn" onClick={addScene}>
          <Plus size={13} strokeWidth={2} />
          Scene
        </button>
        <button type="button" className="tool-btn" disabled={!targetSceneId} title={targetSceneId ? undefined : "Add a scene first"} onClick={addShot}>
          <Plus size={13} strokeWidth={2} />
          Shot
        </button>
      </div>

      <div ref={listRef} className="scene-list" role="grid" aria-label="Scenes and shots" onContextMenu={rowMenu}>
        {project.scenes.length === 0 && (
          <div className="scene-list-empty">
            <p>No scenes yet. Add a scene, then add its shots.</p>
            <button type="button" className="tool-btn" onClick={addScene}>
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
        {project.scenes.length > 0 && listed.length === 0 && (
          <p className="scene-list-empty">Nothing matches "{search.trim()}".</p>
        )}
        <DndContext
          sensors={sensors}
          collisionDetection={outlinerCollisionDetection}
          onDragStart={({ active }) => {
            const found = listed.find((l) => l.scene.id === active.id);
            const shot = listed.flatMap((l) => l.shots).find((item) => item.shot.id === active.id);
            setDragLabel(found ? `Scene ${found.number}` : shot ? `Shot ${shot.id}` : null);
          }}
          onDragEnd={onDragEnd}
          onDragCancel={() => setDragLabel(null)}
        >
          <SortableContext items={listed.map((l) => l.scene.id)} strategy={verticalListSortingStrategy}>
            {listed.map((l) => (
              <SceneGroup
                key={l.scene.id}
                listed={l}
                project={project}
                // While searching, every match is shown.
                collapsed={!searching && !!collapsed[l.scene.id]}
                selected={selection?.kind === "scene" && selectedId === l.scene.id}
                selectedShots={l.shots.flatMap(({ shot }) => ((selection?.kind === "shot" ? selection.ids.includes(shot.id) : highlightedShotId === shot.id) ? [shot.id] : []))}
                dragDisabled={searching}
                act={latest}
              />
            ))}
          </SortableContext>
          <DragOverlay dropAnimation={null}>{dragLabel && <div className="drag-chip">{dragLabel}</div>}</DragOverlay>
        </DndContext>
      </div>
      <KeepPlace box={listRef} selectedId={highlightedShotId ?? (selection?.kind === "scene" ? selectedId : undefined)} />
    </div>
  );
}
