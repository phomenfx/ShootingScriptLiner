/*
 * Dragging in the Outliner. Beside the schedule its rows go to a day, which is
 * handled around both. Everywhere else they are put in order: a scene among the
 * scenes, a setup among its scene's, and a shot on a shot, a setup or a scene.
 */
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { useState, type PointerEvent, type ReactNode } from "react";
import { applyLinking } from "../../commands";
import { outlinerCollisionDetection } from "../../lib/dndCollision";
import { moveScene } from "../../model/edits";
import { dropSetup, dropShot } from "../../model/outline";
import { useProjectStore } from "../../stores/projectStore";
import type { Dragged } from "../schedule/ScheduleDrag";

// Kept as they are: new ones draw every row again.
export const DRAG_AFTER = { activationConstraint: { distance: 6 } };
export const BY_KEYS = { coordinateGetter: sortableKeyboardCoordinates };

/** A row, and what a row can be dropped on. "scene-drop" is the rest of a scene's folder. */
export type ListRow = { type: "scene" | "setup" | "shot" | "scene-drop"; id: string; sceneId: string; setupId?: string; label: string };

type RowDrag = Omit<ListRow, "type"> & {
  type: "scene" | "setup" | "shot";
  /** What stands for it on the schedule, when it is dragged to a day. */
  toDay?: string[];
  disabled: boolean;
};

/** Makes a row one that can be dragged: by its grip, or with a mouse from anywhere on it. A finger on the rest of it scrolls. */
export function useRowDrag({ toDay, disabled, ...row }: RowDrag) {
  const { type, id, label } = row;
  const sortable = useSortable({
    id: toDay ? `list:${id}` : id,
    data: toDay ? ({ type: "items", ids: toDay, label, asScene: type === "scene", listed: true } satisfies Dragged) : (row satisfies ListRow),
    disabled: toDay ? { droppable: true } : disabled,
  });
  const grip = (
    <span className="drag-handle" title={toDay ? "Drag to a day" : "Drag to move"} {...sortable.attributes} {...sortable.listeners} tabIndex={-1}>
      <GripVertical size={13} strokeWidth={1.75} />
    </span>
  );
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && !(e.target as Element).closest("input")) sortable.listeners?.onPointerDown(e);
  };
  return {
    ref: sortable.setNodeRef,
    style: { transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition },
    grip,
    /** For the row itself. */
    onPointerDown,
    dragging: sortable.isDragging,
    /** Something from another folder would go here. Rows of the same one move aside instead. */
    over: sortable.isOver && sortable.activeIndex < 0,
  };
}

/** Rows that move aside for each other. */
export function Sorted({ ids, children }: { ids: string[]; children: ReactNode }) {
  return (
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      {children}
    </SortableContext>
  );
}

export function ListDrag({ toDays, grouped, children }: { toDays: boolean; /** Setups show as folders. */ grouped: boolean; children: ReactNode }) {
  const [label, setLabel] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, DRAG_AFTER), useSensor(KeyboardSensor, BY_KEYS));
  if (toDays) return children;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setLabel(null);
    const from = active.data.current as ListRow;
    const to = over?.data.current as ListRow | undefined;
    if (!to || active.id === over!.id) return;
    if (from.type === "scene") {
      const index = useProjectStore.getState().project.scenes.findIndex((scene) => scene.id === to.id);
      if (to.type === "scene" && index >= 0) applyLinking(moveScene(from.id, index));
    } else if (from.type === "setup") {
      if (to.type === "setup") applyLinking(dropSetup(from.id, to.id));
    } else if (to.type !== "scene") {
      applyLinking(dropShot(from.id, { sceneId: to.sceneId, setupId: to.type === "setup" ? to.id : to.setupId, shotId: to.type === "shot" ? to.id : undefined }, grouped));
    }
  };

  return (
    <DndContext sensors={sensors} collisionDetection={outlinerCollisionDetection} onDragStart={({ active }) => setLabel((active.data.current as ListRow).label)} onDragEnd={onDragEnd} onDragCancel={() => setLabel(null)}>
      {children}
      <DragOverlay dropAnimation={null}>{label && <div className="drag-chip">{label}</div>}</DragOverlay>
    </DndContext>
  );
}
