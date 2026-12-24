/*
 * Alignment guides on one page: while a mark is dragged, lines show where it
 * meets other marks, the middle of the page, or a guide line from the rulers.
 */
import { useRef, useState, type ReactNode } from "react";
import { toLegacyProject } from "../../legacy/legacyView";
import { markBounds, shownMarks } from "../../lib/markBounds";
import { touchScale } from "../../lib/touch";
import { guidesFor, linesOf, snapShift, type Box, type Shift, type ShownGuide, type SnapLines } from "../../model/arrange";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectStore } from "../../stores/projectStore";

/** How close (screen pixels) before a dragged mark is pulled into line. */
const REACH_PX = 5;

export type AlignGuides = {
  /** How far to move a box that `moving` marks would fill, so it lines up. Holding Ctrl turns it off. */
  snap: (box: Box, moving: string[], e: { ctrlKey: boolean; metaKey: boolean }) => Shift;
  /** Draws the guides for the box where it ended up. */
  show: (box: Box) => void;
  clear: () => void;
  layer: ReactNode;
};

/** `k` is page pixels per point. */
export function useAlignGuides(pageNum: number, k: number): AlignGuides {
  // What there is to line up with, worked out once per drag.
  const targets = useRef<SnapLines | null>(null);
  const [shown, setShown] = useState<ShownGuide[]>([]);

  const collect = (moving: string[]): SnapLines => {
    const { alignmentGuides, rulers } = usePrefsStore.getState();
    const out: SnapLines = { x: [], y: [] };
    const project = useProjectStore.getState().project;
    if (alignmentGuides) {
      const legacy = toLegacyProject(project);
      for (const mark of shownMarks(project, pageNum, legacy)) {
        if (moving.includes(mark.id)) continue;
        const lines = linesOf(markBounds(project, mark, legacy));
        out.x.push(...lines.x);
        out.y.push(...lines.y);
      }
      const page = project.script?.pages[pageNum - 1];
      if (page) {
        out.x.push({ at: page.widthPt / 2, from: 0, to: page.heightPt });
        out.y.push({ at: page.heightPt / 2, from: 0, to: page.widthPt });
      }
    }
    if (rulers)
      for (const guide of project.guides ?? [])
        // The guide line is drawn already, so it adds no length of its own.
        if (guide.page === undefined || guide.page === pageNum) out[guide.axis].push({ at: guide.at, from: Infinity, to: -Infinity });
    return out;
  };

  const snap: AlignGuides["snap"] = (box, moving, e) => {
    targets.current ??= collect(moving);
    return e.ctrlKey || e.metaKey ? { dx: 0, dy: 0 } : snapShift(box, targets.current, (REACH_PX * touchScale()) / k);
  };
  const show = (box: Box) => setShown(targets.current ? guidesFor(box, targets.current) : []);
  const clear = () => {
    targets.current = null;
    setShown((now) => (now.length ? [] : now));
  };

  const layer = shown.length > 0 && (
    <g className="align-guides" pointerEvents="none">
      {shown.map((g, i) =>
        g.axis === "x" ? (
          <line key={i} x1={g.at * k} x2={g.at * k} y1={g.from * k - 6} y2={g.to * k + 6} />
        ) : (
          <line key={i} y1={g.at * k} y2={g.at * k} x1={g.from * k - 6} x2={g.to * k + 6} />
        )
      )}
    </g>
  );
  return { snap, show, clear, layer };
}

/** A box with no size, for lining up a single point. */
export const pointBox = (p: { x: number; y: number }): Box => ({ left: p.x, right: p.x, top: p.y, bottom: p.y });
