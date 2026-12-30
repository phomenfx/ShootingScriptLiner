/*
 * Dragging storyboard frames: to a place among others, onto an empty frame or
 * the "+" of a scene, or onto a scene or shot in the Outliner. The Outliner has a
 * drag of its own for its rows, so where the pointer is gets looked up on the
 * page, and what it is over is marked there.
 */
import { DndContext, DragOverlay, MouseSensor, useSensor, useSensors, type DragStartEvent } from "@dnd-kit/core";
import { useRef, useState, type ReactNode } from "react";
import * as commands from "../../commands";
import type { FrameTarget } from "../../commands/frames";
import { AT_POINTER } from "../../lib/dndCollision";
import { findFrame } from "../../model/frames";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { FramePaper } from "./FrameTile";

// Kept as it is: a new one draws every frame again.
const DRAG_AFTER = { activationConstraint: { distance: 6 } };

/** Where frames would go, and the part of the page that shows it. */
type Spot = { el: Element; how: "before" | "after" | "into"; to: FrameTarget; /** In the Outliner. */ listed?: boolean };

function spotAt(x: number, y: number, moving: string[]): Spot | undefined {
  const { project } = useProjectStore.getState();
  const under = document.elementFromPoint(x, y);
  const row = under?.closest<HTMLElement>("[data-shot-id], [data-setup-id], [data-scene-id]");
  if (row) {
    const { shotId, sceneId } = row.dataset;
    if (shotId) return { el: row, how: "into", to: { shotId }, listed: true };
    return sceneId ? { el: row, how: "into", to: { home: sceneId }, listed: true } : undefined;
  }
  const plus = under?.closest<HTMLElement>("[data-new-shot]");
  if (plus) return { el: plus, how: "into", to: { newShotIn: plus.dataset.newShot! } };
  const tile = under?.closest<HTMLElement>("[data-frame-id]");
  const found = findFrame(project, tile?.dataset.frameId);
  if (tile && found) {
    const { frame, frames, frameIndex, home } = found;
    if (moving.includes(frame.id)) return undefined;
    // Drawings with no shot yet go into a frame that waits for one.
    const drawings = moving.every((id) => {
      const one = findFrame(project, id)?.frame;
      return one && !one.shotId && one.marks.length > 0;
    });
    if (drawings && frame.shotId && frame.marks.length === 0) return { el: tile, how: "into", to: { shotId: frame.shotId } };
    const box = tile.getBoundingClientRect();
    if (x < box.left + box.width / 2) return { el: tile, how: "before", to: { home, before: frame.id } };
    return { el: tile, how: "after", to: { home, before: frames[frameIndex + 1]?.id } };
  }
  const group = under?.closest<HTMLElement>("[data-frames-of]");
  return group ? { el: group.querySelector("header") ?? group, how: "into", to: { home: group.dataset.framesOf! } } : undefined;
}

export function FrameDrag({ children }: { children: ReactNode }) {
  const project = useProjectStore((s) => s.project);
  const [moving, setMoving] = useState<string[]>([]);
  // A finger scrolls, and holds for the menu, which moves frames too.
  const sensors = useSensors(useSensor(MouseSensor, DRAG_AFTER));
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const spot = useRef<Spot | undefined>(undefined);

  const mark = (next: Spot | undefined) => {
    spot.current?.el.removeAttribute("data-drop");
    next?.el.setAttribute("data-drop", next.how);
    spot.current = next;
  };
  const start = ({ active }: DragStartEvent) => {
    const { selection } = useSessionStore.getState();
    const id = String(active.id);
    const all = selection?.kind === "frame" && selection.ids.includes(id);
    if (!all) commands.pickFrame(id);
    setMoving(all ? selection.ids : [id]);
  };
  const end = (drop: boolean) => {
    const to = spot.current;
    mark(undefined);
    setMoving([]);
    if (drop && to) commands.moveFramesTo(moving, to.to, to.listed);
  };

  const first = findFrame(project, moving[0])?.frame;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={({ pointerCoordinates }) => {
        pointer.current = pointerCoordinates;
        return [];
      }}
      onDragStart={start}
      onDragMove={() => pointer.current && mark(spotAt(pointer.current.x, pointer.current.y, moving))}
      onDragEnd={() => end(true)}
      onDragCancel={() => end(false)}
    >
      <div className={first ? "frame-groups is-moving" : "frame-groups"}>{children}</div>
      <DragOverlay dropAnimation={null} modifiers={AT_POINTER} style={{ pointerEvents: "none" }}>
        {first && (
          <div className="frame-dragged">
            <FramePaper project={project} frame={first} />
            {moving.length > 1 && <b>{moving.length}</b>}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
