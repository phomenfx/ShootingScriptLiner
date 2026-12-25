/* Small things the page layer draws over the marks, and where the action bar goes. */
import { normalizedToPx } from "../../lib/coords";
import { markBounds } from "../../lib/markBounds";
import { planHandles } from "../../lib/planItems";
import { touchScale } from "../../lib/touch";
import { unionBox, type Box } from "../../model/arrange";
import type { GuideLine, Mark, Project } from "../../model/types";
import type { LineAnnotation } from "../../types/annotations";
import type { Project as DrawnProject } from "../../types/project";
import { ROTATE_GAP_PX } from "./shapes/useShapePage";

type Px = { x: number; y: number };

/** The points of a line in page pixels, and the middle of each segment: where its handles are. */
export function lineHandles(line: LineAnnotation, width: number, height: number): { vertices: Px[]; mids: Px[] } {
  const vertices = line.points.map((point) => normalizedToPx(point, width, height));
  return { vertices, mids: vertices.slice(1).map((to, i) => ({ x: (vertices[i]!.x + to.x) / 2, y: (vertices[i]!.y + to.y) / 2 })) };
}

export function LineHandles({ line, width, height }: { line: LineAnnotation; width: number; height: number }) {
  const { vertices, mids } = lineHandles(line, width, height);
  return (
    <g>
      {vertices.map((at, i) => (
        <circle key={`v${i}`} className="line-handle" cx={at.x} cy={at.y} r={6 * touchScale()} />
      ))}
      {mids.map((at, i) => (
        <circle key={`m${i}`} className="line-handle line-handle-center" cx={at.x} cy={at.y} r={6 * touchScale()} />
      ))}
    </g>
  );
}

/** The guide lines dragged out of the rulers. */
export function GuideLines({ guides, ptPerPx, width, height }: { guides: GuideLine[]; ptPerPx: number; width: number; height: number }) {
  return guides.map((g) => {
    const at = g.at / ptPerPx;
    const ends = g.axis === "x" ? { x1: at, x2: at, y1: 0, y2: height } : { y1: at, y2: at, x1: 0, x2: width };
    return (
      <g key={g.id} className={`ruler-guide ruler-guide-${g.axis}`}>
        <line {...ends} className="ruler-guide-grab" />
        <line {...ends} className="ruler-guide-line" />
      </g>
    );
  });
}

/** The box between two points, whichever way it was dragged. */
export const boxBetween = (a: Px, b: Px): Box => ({ left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) });

/** Every side of a box times `by`. */
export const scaleBox = ({ left, top, right, bottom }: Box, by: number): Box => ({ left: left * by, top: top * by, right: right * by, bottom: bottom * by });

/** The part of the page the action bar keeps clear of, in points: the marks, and the handle that turns a floor plan item. */
export function barBounds(project: Project, drawn: DrawnProject, marks: Mark[], ptPerPx: number): Box | null {
  const box = unionBox(marks.map((mark) => markBounds(project, mark, drawn)));
  const only = marks.length === 1 ? marks[0]! : undefined;
  if (!box || only?.kind !== "shape" || !only.plan || only.shape === "furniture") return box;
  const turn = planHandles(only, ROTATE_GAP_PX * ptPerPx).find(({ handle }) => handle.kind === "turn")?.at.x;
  return turn === undefined ? box : { ...box, left: Math.min(box.left, turn - 8 * ptPerPx), right: Math.max(box.right, turn + 8 * ptPerPx) };
}
