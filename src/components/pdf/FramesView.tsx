/* The storyboard: every frame, by scene, in its own order. */
import { useDraggable } from "@dnd-kit/core";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, FileUp, Minus, Plus, Presentation } from "lucide-react";
import { memo, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { pickKeys } from "../../lib/picking";
import * as commands from "../../commands";
import { useNearScreen } from "../../hooks/useNearScreen";
import { allFrames, findFrame, FRAME_SHAPES, frameFieldChoices, frameFields, frameLabel, frameShape, frameSize, frameText, framesOf, NOT_LINKED, sceneFrames, shotsWithoutFrames, UNORGANIZED, type FrameText } from "../../model/frames";
import { listScenes, sceneHeading } from "../../model/shotList";
import type { Frame, Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { openContextMenu } from "../ContextMenu";
import { NoticeArea } from "../NoticeArea";
import { Menu } from "../topbar/Menu";
import { BoardSwitch } from "./BoardSwitch";
import { FrameDrag } from "./FrameDrag";
import { frameMenu } from "./frameMenu";
import { FrameMarks } from "./SheetMarks";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const isPicture = (file: File) => file.type === "image/png" || file.type === "image/jpeg";
const pictureIn = (data: DataTransfer) => [...data.files].find(isPicture);
const NO_FRAMES: string[] = [];
const NO_FRAMES_YET: Frame[] = [];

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
  const { setFrameColumns, setFoldedFrames, clearSelection } = useSessionStore.getState();
  const viewRef = useRef<HTMLDivElement>(null);

  const picked = selection?.kind === "frame" ? selection.ids : NO_FRAMES;
  const shotId = selection?.kind === "shot" ? selection.ids[0] : undefined;
  // A shot picked in the list shows its first frame.
  const inView = picked[picked.length - 1] ?? (shotId ? framesOf(project, shotId)[0]?.id : undefined);
  const inScene = findFrame(project, inView)?.home;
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
  const loose = project.looseFrames ?? [];
  const homes = [...(loose.length > 0 ? [UNORGANIZED] : []), ...scenes.map(({ scene }) => scene.id)];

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
    commands.pickFrame(next.dataset.frameId!, e.shiftKey ? { shift: true, toggle: false } : undefined);
    next.focus();
  };

  return (
    <div className="pdf-viewer frames-view">
      <div className="script-toolbar" role="toolbar" aria-label="Storyboard">
        <BoardSwitch />
        <span className="script-sep" />
        <button type="button" className="tool-btn tool-btn-main" title="Cuts photos, scans or a PDF of drawn pages into frames" onClick={() => void commands.importBoards()}>
          <FileUp size={14} strokeWidth={1.75} />
          Import boards…
        </button>
        <button type="button" className="tool-btn" title="Adds a blank frame after the one picked" onClick={commands.newFrameHere}>
          <Plus size={13} strokeWidth={2} />
          Frame
        </button>
        <button type="button" className="tool-btn" disabled={missing === 0} title={missing === 0 ? "Every shot has a frame" : `Adds a blank frame for ${plural(missing, "shot")} without one`} onClick={() => commands.boardShots()}>
          Frames for all shots
        </button>
        <span className="script-spacer" />
        <button type="button" className="tool-btn icon" title="Collapse all" aria-label="Collapse every scene" disabled={frames.length === 0 || homes.every((home) => folded.includes(home))} onClick={() => setFoldedFrames(homes)}>
          <ChevronsDownUp size={15} strokeWidth={1.75} />
        </button>
        <button type="button" className="tool-btn icon" title="Expand all" aria-label="Expand every scene" disabled={folded.length === 0} onClick={() => setFoldedFrames([])}>
          <ChevronsUpDown size={15} strokeWidth={1.75} />
        </button>
        <span className="script-sep" />
        <button type="button" className="tool-btn" disabled={sceneFrames(project).length === 0} title="Shows the frames full screen, one at a time" onClick={() => commands.present()}>
          <Presentation size={14} strokeWidth={1.75} />
          Present
        </button>
      </div>

      <div className="pdf-stage">
        <div
          className="frames-scroll"
          ref={viewRef}
          onKeyDown={onKeyDown}
          onClick={(e) => !(e.target as Element).closest("[data-frame-id], header, button") && clearSelection()}
          // Beside the frames, a photo makes a new one. Several, or a PDF, are pages to cut up.
          onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
          onDrop={(e) => {
            if (e.defaultPrevented || e.dataTransfer.files.length === 0) return;
            e.preventDefault();
            const files = [...e.dataTransfer.files].filter((file) => isPicture(file) || /\.pdf$/i.test(file.name));
            if (files.length === 1 && isPicture(files[0]!)) void commands.newFrameWithPicture(files[0]!);
            else if (files.length > 0) void commands.importBoards(files);
          }}
        >
          {frames.length === 0 && (
            <div className="pdf-placeholder-inner">
              <p className="pdf-placeholder-title">No storyboard frames yet</p>
              <p>Bring in boards drawn on paper, draw on a frame, or give it a photo. Frames have their own order: moving one never changes the shot list.</p>
              <div className="pdf-placeholder-actions">
                <button type="button" onClick={() => void commands.importBoards()}>
                  Import boards…
                </button>
                {missing > 0 && (
                  <button type="button" onClick={() => commands.boardShots()}>
                    {missing === 1 ? "A frame for the shot" : `A frame for each of ${missing} shots`}
                  </button>
                )}
                <button type="button" onClick={commands.newFrameHere}>
                  Add a blank frame
                </button>
              </div>
            </div>
          )}
          {frames.length > 0 && (
            <FrameDrag>
              {loose.length > 0 && <FrameGroup project={project} home={UNORGANIZED} number="0" heading="Unorganized" frames={loose} columns={columns} picked={picked} />}
              {scenes.map(({ scene, number }) => (
                <FrameGroup key={scene.id} project={project} home={scene.id} number={number} heading={sceneHeading(scene)} frames={scene.frames ?? NO_FRAMES_YET} columns={columns} picked={picked} shotId={shotId} current={selection?.kind === "scene" && selection.ids.includes(scene.id)} />
              ))}
            </FrameDrag>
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

type GroupProps = { project: Project; /** The scene, or UNORGANIZED. */ home: string; number: string; heading: string; frames: Frame[]; columns: number; picked: string[]; shotId?: string; /** The scene is picked, so frames are pasted here. */ current?: boolean };

/** The frames of a scene, or those in none, which are only there to be sorted. */
function FrameGroup({ project, home, number, heading, frames, columns, picked, shotId, current }: GroupProps) {
  const isScene = home !== UNORGANIZED;
  const name = isScene ? `scene ${number}` : heading;
  const missing = isScene ? shotsWithoutFrames(project, home).length : 0;
  const folded = useSessionStore((s) => s.foldedFrames.includes(home));
  const cut = useSessionStore((s) => (s.outlineClipboard?.kind === "frames" && s.outlineClipboard.cut ? s.outlineClipboard.frames : undefined));
  return (
    <section className="scene-frames" aria-label={isScene ? `Scene ${number}` : heading} data-frames-of={home}>
      <header className={current ? "selected" : undefined} onClick={(e) => isScene && !(e.target as Element).closest("button") && useSessionStore.getState().select("scene", home)}>
        <button type="button" className="frames-fold" aria-expanded={!folded} aria-label={`Frames of ${name}`} title={folded ? "Show these frames" : "Fold these frames"} onClick={() => foldFrames(home, !folded)}>
          {folded ? <ChevronRight size={14} strokeWidth={2} /> : <ChevronDown size={14} strokeWidth={2} />}
          <b>{number}</b>
        </button>
        <h3>{heading}</h3>
        <small>{frames.length > 0 ? plural(frames.length, "frame") : "No frames yet"}</small>
        {missing > 0 && (
          <button type="button" className="link-btn" onClick={() => commands.boardShots(home)}>
            {missing === 1 ? "Add a frame for 1 shot without one" : `Add frames for ${missing} shots without one`}
          </button>
        )}
      </header>
      {!folded && (
        <div className="frame-grid" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {frames.map((frame) => {
            const { number: label = "", details, caption = "" } = frameText(project, frame);
            return <FrameTile key={frame.id} project={project} frame={frame} label={frameLabel(project, frame.id)} number={label} details={details} caption={caption} selected={picked.includes(frame.id)} ofShot={!!shotId && frame.shotId === shotId} cut={!!cut?.some((one) => one.id === frame.id)} />;
          })}
          {isScene && (
            <button type="button" className="frame-new" data-new-shot={home} title={`Add a frame to scene ${number}`} aria-label={`Add a frame to scene ${number}`} onClick={() => commands.newFrame(home)}>
              <Plus size={18} strokeWidth={1.75} />
              {/* What dropping frames here makes. */}
              <span>New shot</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** Folds or unfolds the frames of one scene, or those in none. */
function foldFrames(home: string, fold: boolean): void {
  const { foldedFrames, setFoldedFrames } = useSessionStore.getState();
  setFoldedFrames(fold ? [...foldedFrames, home] : foldedFrames.filter((id) => id !== home));
}

type TileProps = { project: Project; frame: Frame; label: string; number: string; details: string; caption: string; selected: boolean; ofShot: boolean; cut: boolean };

/** Everything a tile shows but the project it is in, which changes with every edit anywhere. */
const sameTile = (a: TileProps, b: TileProps) =>
  a.frame === b.frame && a.label === b.label && a.number === b.number && a.details === b.details && a.caption === b.caption && a.selected === b.selected && a.ofShot === b.ofShot && a.cut === b.cut && a.project.settings === b.project.settings && a.project.assets === b.project.assets;

const FrameTile = memo(function FrameTile({ project, frame, label, number, details, caption, selected, ofShot, cut }: TileProps) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: frame.id });
  const [over, setOver] = useState(false);
  const className = ["frame-tile", selected && "selected", ofShot && "of-shot", (isDragging || cut) && "is-dragging", over && "is-over"].filter(Boolean).join(" ");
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
      onClick={(e) => {
        commands.pickFrame(frame.id, pickKeys(e));
        e.currentTarget.focus();
      }}
      onDoubleClick={() => commands.openFrame(frame.id)}
      onContextMenu={(e) => {
        // On one of several picked, it is about all of them.
        if (!selected) commands.pickFrame(frame.id);
        const { selection } = useSessionStore.getState();
        openContextMenu(e, frameMenu(useProjectStore.getState().project, selection?.ids ?? [frame.id]));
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
        commands.pickFrame(frame.id);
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
