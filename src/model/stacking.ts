/**
 * Front and back order. A mark's `level` says how far forward it was sent;
 * no level is 0. Within one level the usual order holds: images at the bottom,
 * then shapes, lines, and notes on top. Highlights always lie under everything,
 * so they only stack among themselves.
 */
import type { Edit } from "./edits";
import type { Mark } from "./types";

export const levelOf = (mark: Pick<Mark, "level"> | undefined): number => mark?.level ?? 0;

const KIND_RANK: Record<Mark["kind"], number> = { image: 0, shape: 1, line: 2, text: 3 };
/** On floor plans the set lies under what stands in it, however it was drawn. */
const PLAN_ORDER = ["furniture", "wall", "window", "door", "north", "axis", "move", "stand", "light", "actor", "camera"];
const rankOf = (mark: Mark): number => KIND_RANK[mark.kind] + (mark.kind === "shape" && mark.plan ? (PLAN_ORDER.indexOf(mark.shape) + 1) / 20 : 0);

const isHighlight = (mark: Mark) => mark.kind === "shape" && mark.shape === "highlight";

/** The levels in use, back to front. Always has at least one. */
export function levelsIn(marks: Pick<Mark, "level">[]): number[] {
  const levels = [...new Set(marks.map(levelOf))].sort((a, b) => a - b);
  return levels.length ? levels : [0];
}

/** Marks from back to front, the way they are drawn. */
export function stackOrder(marks: Mark[]): Mark[] {
  return marks
    .map((mark, index) => ({ mark, index }))
    .sort((a, b) => levelOf(a.mark) - levelOf(b.mark) || rankOf(a.mark) - rankOf(b.mark) || a.index - b.index)
    .map((x) => x.mark);
}

function withLevel(mark: Mark, level: number): Mark {
  if (levelOf(mark) === level) return mark;
  if (level !== 0) return { ...mark, level };
  const { level: _gone, ...rest } = mark;
  return rest as Mark;
}

/** Brings marks in front of (or sends them behind) everything else on their page. */
export const restack =
  (markIds: string[], to: "front" | "back"): Edit =>
  (project) => {
    const ids = new Set(markIds);
    const levels = new Map<string, number>();
    const stacks = new Map<string, Mark[]>();
    for (const mark of project.marks) {
      const key = `${mark.page}/${isHighlight(mark)}`;
      stacks.set(key, [...(stacks.get(key) ?? []), mark]);
    }
    for (const stack of stacks.values()) {
      const picked = stack.filter((mark) => ids.has(mark.id));
      const rest = stack.filter((mark) => !ids.has(mark.id));
      if (picked.length === 0 || rest.length === 0) continue;
      const order = stackOrder(stack);
      const there = to === "front" ? order.slice(-picked.length) : order.slice(0, picked.length);
      if (there.every((mark) => ids.has(mark.id))) continue;
      // The picked marks keep their order among themselves.
      const own = levelsIn(picked);
      const step = (mark: Mark) => own.indexOf(levelOf(mark));
      const front = Math.max(0, ...rest.map(levelOf)) + 1;
      const back = Math.min(0, ...rest.map(levelOf)) - own.length;
      const next = stack.map((mark) => ({ id: mark.id, level: ids.has(mark.id) ? (to === "front" ? front : back) + step(mark) : levelOf(mark) }));
      // Close the gaps, so the numbers stay small however often things are moved.
      const used = levelsIn(next);
      const above = used.filter((level) => level > 0);
      const below = used.filter((level) => level < 0).reverse();
      for (const { id, level } of next) levels.set(id, level > 0 ? above.indexOf(level) + 1 : level < 0 ? -below.indexOf(level) - 1 : 0);
    }
    if (levels.size === 0) return project;
    return { ...project, marks: project.marks.map((mark) => withLevel(mark, levels.get(mark.id) ?? levelOf(mark))) };
  };

/** New marks go on the page's top level, so nothing brought to the front hides them. */
export function onTop(marks: Mark[], existing: Mark[]): Mark[] {
  return marks.map((mark) => {
    if (mark.level !== undefined) return mark;
    const top = Math.max(0, ...existing.filter((m) => m.page === mark.page && isHighlight(m) === isHighlight(mark)).map(levelOf));
    return withLevel(mark, top);
  });
}
