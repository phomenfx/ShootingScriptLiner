/* The storyboard: every frame, by scene, in its own order. */
import { closestCenter, DndContext, DragOverlay, MouseSensor, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { rectSortingStrategy, SortableContext, useSortable } from "@dnd-kit/sortable";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Minus, Plus, Presentation } from "lucide-react";
import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";
import * as commands from "../../commands";
import { useNearScreen } from "../../hooks/useNearScreen";
import { allFrames, findFrame, FRAME_SHAPES, frameFieldChoices, frameFields, frameLabel, frameShape, frameSize, frameText, framesOf, NOT_LINKED, shotsWithoutFrames, type FrameText } from "../../model/frames";
import { listScenes } from "../../model/shotList";
import type { Frame, Project, Scene } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { openContextMenu } from "../ContextMenu";
import { NoticeArea } from "../NoticeArea";
import { Menu } from "../topbar/Menu";
import { BoardSwitch } from "./BoardSwitch";
import { frameMenu } from "./frameMenu";
import { FrameMarks } from "./SheetMarks";

// Kept as it is: a new one draws every frame again.
const DRAG_AFTER = { activationConstraint: { distance: 6 } };

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const pictureIn = (data: DataTransfer) => [...data.files].find((file) => file.type === "image/png" || file.type === "image/jpeg");

/** What a scene is called above its frames. */
export function sceneTitle(scene: Scene): string {
  const { indicator, location, time } = scene.heading;
  return [[indicator, location].filter(Boolean).join(" "), time].filter(Boolean).join(" - ") || "Untitled scene";
}

/**
 * A frame among others: one with nothing in it yet is an outline, so what is
 * drawn stands out. Out of sight it keeps its place, and isn't drawn.
 */
export function FrameThumb({ project, frame }: { project: Project; frame: Frame }) {
  const paper = useRef<HTMLDivElement>(null);
  const near = useNearScreen(paper, ".frames-scroll, .frame-strip", ".scene-frames");
  const { widthPt, heightPt } = frameSize(project);
  const isEmpty = frame.marks.length === 0;
  return (
    <div ref={paper} className={isEmpty ? "frame-paper is-empty" : "frame-paper"} style={{ aspectRatio: `${widthPt} / ${heightPt}` }}>
      {isEmpty ? "Empty" : near && <FramePaper project={project} frame={frame} />}
    </div>
  );
}

/** A frame as drawn, as wide as its place. */
export function FramePaper({ project, frame }: { project: Project; frame: Frame }) {
  const { widthPt, heightPt } = frameSize(project);
  return (
    <svg className="frame-paper" viewBox={`0 0 ${widthPt} ${heightPt}`} style={{ aspectRatio: `${widthPt} / ${heightPt}` }} aria-hidden="true">
      <FrameMarks project={project} frame={frame} />
    </svg>
  );
}

export function FrameWords({ text }: { text: FrameText }) {
  if (!text.number && !text.details && !text.caption) return null;
  return (
    <div className="frame-words">
      {(text.number || text.details) && (
        <p>
          {text.number && <b className={text.number === NOT_LINKED ? "is-loose" : undefined}>{text.number}</b>}
          {text.details && <span>{text.details}</span>}
        </p>
      )}
      {text.caption && <p className="frame-caption">{text.caption}</p>}
    </div>
  );
}

export function FramesView() {
  const project = useProjectStore((s) => s.project);
  const selection = useSessionStore((s) => s.selection);
  const columns = useSessionStore((s) => s.frameColumns);
  const folded = useSessionStore((s) => s.foldedFrames);
  const { setFrameColumns, setFoldedFrames, select, clearSelection } = useSessionStore.getState();
  const [dragging, setDragging] = useState<string | null>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  // A finger scrolls, and holds for the menu, which moves frames too.
  const sensors = useSensors(useSensor(MouseSensor, DRAG_AFTER));

  const picked = selection?.kind === "frame" ? selection.ids[0] : undefined;
  const shotId = selection?.kind === "shot" ? selection.ids[0] : undefined;
  // A shot picked in the list shows its first frame.
  const inView = picked ?? (shotId ? framesOf(project, shotId)[0]?.id : undefined);
  const inScene = findFrame(project, inView)?.scene.id;
  // A frame picked elsewhere opens its scene.
  useEffect(() => {
    if (inScene) foldFrames(inScene, false);
  }, [inView, inScene]);
  useEffect(() => {
    if (inView) viewRef.current?.querySelector(`[data-frame-id="${CSS.escape(inView)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [inView]);

  const frames = allFrames(project);
  const missing = shotsWithoutFrames(project).length;
  const scenes = listScenes(project);
  const dragged = findFrame(project, dragging)?.frame;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(null);
    if (!over || active.id === over.id) return;
    const { sceneId, at } = over.data.current as { sceneId: string; at: number };
    commands.dropFrame(String(active.id), sceneId, at);
  };

  /** Arrows go from frame to frame, up and down by what sits above and below. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const tile = (e.target as Element).closest<HTMLElement>("[data-frame-id]");
    if (!tile || e.target !== tile || e.ctrlKey || e.metaKey || e.altKey) return;
    const id = tile.dataset.frameId!;
    if (e.key === "Enter") {
      e.preventDefault();
      commands.openFrame(id);
      return;
    }
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 0, ArrowDown: 0 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    const tiles = [...viewRef.current!.querySelectorAll<HTMLElement>("[data-frame-id]")];
    let next = by ? tiles[tiles.indexOf(tile) + by] : undefined;
    if (!by) {
      const from = tile.getBoundingClientRect();
      const down = e.key === "ArrowDown";
      const rows = tiles.map((el) => ({ el, box: el.getBoundingClientRect() })).filter(({ box }) => (down ? box.top > from.top + 4 : box.top < from.top - 4));
      const row = down ? Math.min(...rows.map(({ box }) => box.top)) : Math.max(...rows.map(({ box }) => box.top));
      next = rows.filter(({ box }) => Math.abs(box.top - row) < 4).sort((a, b) => Math.abs(a.box.left - from.left) - Math.abs(b.box.left - from.left))[0]?.el;
    }
    if (!next) return;
    select("frame", next.dataset.frameId!);
    next.focus();
  };

  return (
    <div className="pdf-viewer frames-view">
      <div className="script-toolbar" role="toolbar" aria-label="Storyboard">
        <BoardSwitch />
        <span className="script-sep" />
        <button type="button" className="tool-btn" title="Adds a blank frame after the one picked" onClick={commands.newFrameHere}>
          <Plus size={13} strokeWidth={2} />
          Frame
        </button>
        <button type="button" className="tool-btn" disabled={missing === 0} title={missing === 0 ? "Every shot has a frame" : `Adds a blank frame for ${plural(missing, "shot")} without one`} onClick={() => commands.boardShots()}>
          Frames for all shots
        </button>
        <span className="script-spacer" />
        <button type="button" className="tool-btn icon" title="Collapse all" aria-label="Collapse every scene" disabled={frames.length === 0 || scenes.every(({ scene }) => folded.includes(scene.id))} onClick={() => setFoldedFrames(scenes.map(({ scene }) => scene.id))}>
          <ChevronsDownUp size={15} strokeWidth={1.75} />
        </button>
        <button type="button" className="tool-btn icon" title="Expand all" aria-label="Expand every scene" disabled={folded.length === 0} onClick={() => setFoldedFrames([])}>
          <ChevronsUpDown size={15} strokeWidth={1.75} />
        </button>
        <span className="script-sep" />
        <button type="button" className="tool-btn" disabled={frames.length === 0} title="Shows the frames full screen, one at a time" onClick={() => commands.present()}>
          <Presentation size={14} strokeWidth={1.75} />
          Present
        </button>
      </div>

      <div className="pdf-stage">
        <div
          className="frames-scroll"
          ref={viewRef}
          onKeyDown={onKeyDown}
          onClick={(e) => !(e.target as Element).closest("[data-frame-id], button") && clearSelection()}
          // Beside the frames, a photo makes a new one and a PDF adds its pages.
          onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
          onDrop={(e) => {
            if (e.defaultPrevented || e.dataTransfer.files.length === 0) return;
            e.preventDefault();
            const [picture, file] = [pictureIn(e.dataTransfer), e.dataTransfer.files[0]!];
            if (picture) void commands.newFrameWithPicture(picture);
            else if (/\.pdf$/i.test(file.name)) void commands.addBoardPages(file);
          }}
        >
          {frames.length === 0 && (
            <div className="pdf-placeholder-inner">
              <p className="pdf-placeholder-title">No storyboard frames yet</p>
              <p>Draw on a frame, or give it a photo. Frames have their own order: moving one never changes the shot list.</p>
              <div className="pdf-placeholder-actions">
                {missing > 0 && (
                  <button type="button" onClick={() => commands.boardShots()}>
                    {missing === 1 ? "A frame for the shot" : `A frame for each of ${missing} shots`}
                  </button>
                )}
                <button type="button" onClick={commands.newFrameHere}>
                  Add a blank frame
                </button>
                <button type="button" onClick={() => void commands.importBoardPages()}>
                  Storyboard PDF…
                </button>
              </div>
            </div>
          )}
          {frames.length > 0 && (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={({ active }) => setDragging(String(active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
              {scenes.map(({ scene, number }) => (
                <SceneFrames key={scene.id} project={project} sceneId={scene.id} number={number} columns={columns} picked={picked} shotId={shotId} />
              ))}
              <DragOverlay dropAnimation={null}>{dragged && <FrameThumb project={project} frame={dragged} />}</DragOverlay>
            </DndContext>
          )}
        </div>
        <NoticeArea over />
      </div>

      <div className="script-bottombar">
        <Menu
          triggerClassName="script-view-picker"
          triggerLabel="Frame shape"
          trigger={
            <>
              <span>{frameShape(project).label}</span>
              <ChevronDown size={12} strokeWidth={1.75} />
            </>
          }
          entries={FRAME_SHAPES.map(({ id, label }) => ({ kind: "radio" as const, label, checked: frameShape(project).id === id, onSelect: () => commands.setStoryboardShape(id) }))}
        />
        <Menu
          triggerClassName="script-view-picker"
          triggerLabel="What is written under frames"
          trigger={
            <>
              <span>Under frames</span>
              <ChevronDown size={12} strokeWidth={1.75} />
            </>
          }
          entries={frameFieldChoices(project).map(({ id, label }) => ({ kind: "check" as const, label, checked: frameFields(project).includes(id), onChange: () => commands.setStoryboardField(id) }))}
        />
        <span className="script-spacer" />
        <span className="sheet-count">{plural(frames.length, "frame")}</span>
        <span className="script-sep" />
        <button type="button" className="script-iconbtn" title="Smaller frames" disabled={columns >= 6} onClick={() => setFrameColumns(columns + 1)}>
          <Minus size={14} strokeWidth={1.75} />
        </button>
        <span className="sheet-count">{columns} across</span>
        <button type="button" className="script-iconbtn" title="Bigger frames" disabled={columns <= 1} onClick={() => setFrameColumns(columns - 1)}>
          <Plus size={14} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}

function SceneFrames({ project, sceneId, number, columns, picked, shotId }: { project: Project; sceneId: string; number: string; columns: number; picked?: string; shotId?: string }) {
  const scene = project.scenes.find((one) => one.id === sceneId)!;
  const frames = scene.frames ?? [];
  const { setNodeRef, isOver } = useDroppable({ id: `scene-frames:${sceneId}`, disabled: frames.length > 0, data: { sceneId, at: 0 } });
  const missing = shotsWithoutFrames(project, sceneId).length;
  const folded = useSessionStore((s) => s.foldedFrames.includes(sceneId));
  return (
    <section className="scene-frames" aria-label={`Scene ${number}`}>
      <header>
        <button type="button" className="frames-fold" aria-expanded={!folded} aria-label={`Frames of scene ${number}`} title={folded ? "Show this scene's frames" : "Fold this scene"} onClick={() => foldFrames(sceneId, !folded)}>
          {folded ? <ChevronRight size={14} strokeWidth={2} /> : <ChevronDown size={14} strokeWidth={2} />}
          <b>{number}</b>
        </button>
        <h3>{sceneTitle(scene)}</h3>
        <small>{frames.length > 0 ? plural(frames.length, "frame") : "No frames yet"}</small>
        {missing > 0 && (
          <button type="button" className="link-btn" onClick={() => commands.boardShots(sceneId)}>
            {missing === 1 ? "Add a frame for 1 shot without one" : `Add frames for ${missing} shots without one`}
          </button>
        )}
      </header>
      {!folded && <SortableContext items={frames.map((frame) => frame.id)} strategy={rectSortingStrategy}>
        <div className={isOver ? "frame-grid is-over" : "frame-grid"} ref={setNodeRef} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {frames.map((frame, at) => {
            const { number: name = "", details, caption = "" } = frameText(project, frame);
            return <FrameTile key={frame.id} project={project} frame={frame} sceneId={sceneId} at={at} label={frameLabel(project, frame.id)} number={name} details={details} caption={caption} selected={frame.id === picked} ofShot={!!shotId && frame.shotId === shotId} />;
          })}
          <button type="button" className="frame-new" title={`Add a frame to scene ${number}`} aria-label={`Add a frame to scene ${number}`} onClick={() => commands.newFrame(sceneId)}>
            <Plus size={18} strokeWidth={1.75} />
          </button>
        </div>
      </SortableContext>}
    </section>
  );
}

/** Folds or unfolds the frames of one scene. */
function foldFrames(sceneId: string, fold: boolean): void {
  const { foldedFrames, setFoldedFrames } = useSessionStore.getState();
  setFoldedFrames(fold ? [...foldedFrames, sceneId] : foldedFrames.filter((id) => id !== sceneId));
}

type TileProps = { project: Project; frame: Frame; sceneId: string; at: number; label: string; number: string; details: string; caption: string; selected: boolean; ofShot: boolean };

/** Everything a tile shows but the project it is in, which changes with every edit anywhere. */
const sameTile = (a: TileProps, b: TileProps) =>
  a.frame === b.frame && a.at === b.at && a.sceneId === b.sceneId && a.label === b.label && a.number === b.number && a.details === b.details && a.caption === b.caption && a.selected === b.selected && a.ofShot === b.ofShot && a.project.settings === b.project.settings && a.project.assets === b.project.assets;

const FrameTile = memo(function FrameTile({ project, frame, sceneId, at, label, number, details, caption, selected, ofShot }: TileProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: frame.id, data: { sceneId, at } });
  const [over, setOver] = useState(false);
  const pick = () => useSessionStore.getState().select("frame", frame.id);
  const className = ["frame-tile", selected && "selected", ofShot && "of-shot", isDragging && "is-dragging", over && "is-over"].filter(Boolean).join(" ");
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-frame-id={frame.id}
      className={className}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Frame ${label}`}
      style={{ transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined, transition }}
      onClick={(e) => {
        pick();
        e.currentTarget.focus();
      }}
      onDoubleClick={() => commands.openFrame(frame.id)}
      onContextMenu={(e) => {
        pick();
        openContextMenu(e, frameMenu(useProjectStore.getState().project, frame.id));
      }}
      onDragStart={(e) => e.preventDefault()}
      // A photo dropped on a frame becomes its picture.
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const file = pictureIn(e.dataTransfer);
        if (!file) return;
        e.preventDefault();
        pick();
        void commands.setFramePicture(frame.id, file);
      }}
    >
      <FrameThumb project={project} frame={frame} />
      <FrameWords text={{ ...(number ? { number } : {}), details, ...(caption ? { caption } : {}) }} />
      {(["before", "after"] as const).map((side) => (
        <button
          key={side}
          type="button"
          tabIndex={-1}
          className={`frame-add is-${side}`}
          title={`Add a frame ${side} this one`}
          aria-label={`Add a frame ${side} ${label}`}
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            commands.newFrameBeside(frame.id, side);
          }}
        >
          <Plus size={14} strokeWidth={2.25} />
        </button>
      ))}
    </div>
  );
}, sameTile);
