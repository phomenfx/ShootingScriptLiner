import {
  closestCenter,
  pointerWithin,
  type CollisionDetection,
  type Modifier,
} from "@dnd-kit/core";

/** What is dragged can be wide, so what stands for it follows the pointer, wherever it was taken. */
const atPointer: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
  if (!(activatorEvent instanceof MouseEvent) || !draggingNodeRect) return transform;
  return { ...transform, x: transform.x + activatorEvent.clientX - draggingNodeRect.left + 12, y: transform.y + activatorEvent.clientY - draggingNodeRect.top - 12 };
};
export const AT_POINTER = [atPointer];

/**
 * What is under the pointer and in sight. Rows scrolled out of a list or table are still measured
 * where they would be, which is behind the panels over or under it.
 */
const underPointer: CollisionDetection = (args) => {
  const at = args.pointerCoordinates;
  return pointerWithin(args).filter((hit) => {
    const node = args.droppableContainers.find((container) => container.id === hit.id)?.node.current;
    const around = node?.parentElement?.closest(".scene-list, .shot-table-scroll")?.getBoundingClientRect();
    return !around || !at || (at.x >= around.left && at.x <= around.right && at.y >= around.top && at.y <= around.bottom);
  });
};

/**
 * Scenes, setups and shots share one DndContext. Without filtering, dragging a
 * shot often "hits" the folder it is in instead of another shot row.
 */
export const outlinerCollisionDetection: CollisionDetection = (args) => {
  const active = args.active.data.current;
  const only = (type: string, sceneId?: string) => ({
    ...args,
    droppableContainers: args.droppableContainers.filter(({ data }) => data.current?.type === type && (!sceneId || data.current.sceneId === sceneId)),
  });

  if (active?.type === "shot") {
    for (const type of ["shot", "setup"]) {
      const hits = underPointer(only(type));
      if (hits.length > 0) return hits;
    }
    return closestCenter(only("scene-drop"));
  }
  // A setup belongs to its scene, so it only moves among that scene's.
  return closestCenter(active?.type === "setup" ? only("setup", active.sceneId) : only("scene"));
};

/** On the schedule a day is dropped on a day, and anything else on the row under the pointer, or the day or list it is over. */
export const scheduleCollision: CollisionDetection = (args) => {
  const typeOf = (id: string | number) => args.droppableContainers.find((container) => container.id === id)?.data.current?.type;
  const hits = underPointer(args);
  if (args.active.data.current?.type === "day") return hits.filter((hit) => typeOf(hit.id) === "day");
  const rows = hits.filter((hit) => typeOf(hit.id) === "row");
  return rows.length > 0 ? rows : hits;
};
