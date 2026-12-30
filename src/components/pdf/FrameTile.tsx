/** One storyboard frame: as drawn, small among others, with its words, and as something to pick, open and drag. */
import { useDraggable } from "@dnd-kit/core";
import { Plus } from "lucide-react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as commands from "../../commands";
import { useNearScreen } from "../../hooks/useNearScreen";
import { pickKeys } from "../../lib/picking";
import { frameSize, NOT_LINKED, type FrameText } from "../../model/frames";
import type { Frame, Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { openContextMenu } from "../ContextMenu";
import { frameMenu } from "./frameMenu";
import { FrameMarks } from "./SheetMarks";

export const isPicture = (file: File) => file.type === "image/png" || file.type === "image/jpeg";
const pictureIn = (data: DataTransfer) => [...data.files].find(isPicture);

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

/** How a frame shows that it is picked, is of the picked shot, or was cut. */
export type TileState = { selected: boolean; ofShot: boolean; cut: boolean };

/** What every frame does, in the list and on a sheet, where it has a place of its own. */
export function FrameTile({ frame, label, selected, ofShot, cut, style, children }: TileState & { frame: Frame; label: string; style?: CSSProperties; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: frame.id });
  const [over, setOver] = useState(false);
  const className = ["frame-tile", style && "on-sheet", selected && "selected", ofShot && "of-shot", (isDragging || cut) && "is-dragging", over && "is-over"].filter(Boolean).join(" ");
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-frame-id={frame.id}
      className={className}
      style={style}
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
      {children}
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
}
