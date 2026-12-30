/*
 * Dragging on the schedule: rows and days in its table, and setups, shots and
 * scenes from the list beside it. It is around both, as they are in different
 * panels.
 */
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { useState, type ReactNode } from "react";
import { applySchedule, draggedWith, takeOff } from "../../commands";
import { AT_POINTER, scheduleCollision } from "../../lib/dndCollision";
import { addBefore, addToDay, moveDay, putOnDay, takePlaceOf } from "../../model/schedule";
import { useProjectStore } from "../../stores/projectStore";

/** What is being dragged: a day, or items to put on one. */
export type Dragged = { type: "day"; id: string; label: string } | { type: "items"; ids: string[]; label: string; /** They are a scene. */ asScene?: boolean; /** From the list. Those are added to a day, and stay where they already are. */ listed?: boolean };

/** Where it can go: in a row's place, at the end of a day, or on the list, which takes it off its day. */
export type DropPlace = { type: "row"; id: string; /** What is in it shows under it, so things go before it. */ open: boolean } | { type: "day"; id: string } | { type: "list" };

// Kept as it is: a new one draws every row again.
const DRAG_AFTER = { activationConstraint: { distance: 6 } };

/** One of several picked shots brings the others along. */
function whole(dragged: Dragged): Dragged {
  if (dragged.type === "day" || dragged.asScene) return dragged;
  const ids = draggedWith(dragged.ids, dragged.listed);
  return ids.length > dragged.ids.length ? { ...dragged, ids, label: `${ids.length} shots` } : dragged;
}

export function ScheduleDrag({ children }: { children: ReactNode }) {
  const [label, setLabel] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, DRAG_AFTER));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setLabel(null);
    const from = whole(active.data.current as Dragged);
    const to = over?.data.current as DropPlace | undefined;
    if (!to) return;
    if (from.type === "day") {
      if (to.type === "day") applySchedule(moveDay(from.id, useProjectStore.getState().project.days!.findIndex((day) => day.id === to.id)));
    } else if (from.listed) {
      if (to.type === "row") applySchedule(addBefore(from.ids, to.id, from.asScene));
      else if (to.type === "day") applySchedule(addToDay(from.ids, to.id, undefined, from.asScene));
    } else if (to.type === "row") applySchedule(takePlaceOf(from.ids, to.id, to.open ? false : undefined, from.asScene));
    else if (to.type === "day") applySchedule(putOnDay(from.ids, to.id, undefined, from.asScene));
    else takeOff(from.ids);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={scheduleCollision} onDragStart={({ active }) => setLabel(whole(active.data.current as Dragged).label)} onDragEnd={onDragEnd} onDragCancel={() => setLabel(null)}>
      {children}
      <DragOverlay dropAnimation={null} modifiers={AT_POINTER}>
        {label && <div className="drag-chip">{label}</div>}
      </DragOverlay>
    </DndContext>
  );
}
