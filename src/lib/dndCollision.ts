import {
  closestCenter,
  pointerWithin,
  type CollisionDetection,
} from "@dnd-kit/core";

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
      const hits = pointerWithin(only(type));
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
  const hits = pointerWithin(args);
  if (args.active.data.current?.type === "day") return hits.filter((hit) => typeOf(hit.id) === "day");
  const rows = hits.filter((hit) => typeOf(hit.id) === "row");
  return rows.length > 0 ? rows : hits;
};
