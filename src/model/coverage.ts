/*
 * Coverage check: script text inside scenes that no line runs past. Headings,
 * page numbers, running headers and what comes before the first scene don't
 * count, and neither do hidden lines.
 */
import { findShot } from "./edits";
import type { PageText, TextLine } from "./findText";
import { isPageHeader } from "./scriptCompare";
import { parseSceneHeading } from "./sceneDetect";
import type { LineMark, Project } from "./types";

/** A passage with no line, as fractions of its page. */
export type OpenPassage = { x0: number; x1: number; top: number; bottom: number };

/** "(CONTINUED)", "(MORE)", "CONTINUED: (2)", and transitions such as "CUT TO:". */
const NOT_ACTION = /^\(?(continued|cont[’']?d|more)\)?:?(\s*\(\d+\))?$|^[A-Z .]+:$|^fade (in|out)[.:]?$/i;
export const isTransition = (text: string) => NOT_ACTION.test(text) && (text === text.toUpperCase() || text.startsWith("("));

/** The lines of each page that should be covered: those of scenes, without what isn't filmed. */
export function sceneText(pages: PageText[]): TextLine[][] {
  const header = isPageHeader(pages.map((page) => page.lines.map((line) => line.text)));
  let inScene = false;
  return pages.map((page, p) =>
    page.lines.filter((line, i) => {
      const text = line.text.trim();
      if (parseSceneHeading(text)) {
        inScene = true;
        return false;
      }
      return inScene && !!text && !header(p, i) && !isTransition(text);
    })
  );
}

/** Whether the script has any scenes in its text to check. */
export const hasSceneText = (pages: PageText[]): boolean => sceneText(pages).some((lines) => lines.length > 0);

const SLACK_PT = 2;
/** Lines of text this far apart or less, in line heights, are one passage. */
const SAME_PASSAGE = 0.7;

const isShown = (project: Project, line: LineMark) => {
  const found = findShot(project, line.shotId);
  return !found || (found.shot.visible && found.scene.visible);
};

/** The passages of one page no shown line runs past. `lines` are the page's from `sceneText`. */
export function openPassages(project: Project, pageNumber: number, lines: TextLine[]): OpenPassage[] {
  const height = project.script?.pages[pageNumber - 1]?.heightPt;
  if (!height || lines.length === 0) return [];
  const slack = SLACK_PT / height;
  const spans = project.marks.flatMap((mark) => {
    if (mark.kind !== "line" || mark.page !== pageNumber || !isShown(project, mark)) return [];
    const ys = mark.points.map((point) => point.y / height);
    return [{ from: Math.min(...ys) - slack, to: Math.max(...ys) + slack }];
  });
  const out: OpenPassage[] = [];
  let last: TextLine | undefined;
  for (const line of lines) {
    const middle = (line.top + line.bottom) / 2;
    if (spans.some(({ from, to }) => middle >= from && middle <= to)) {
      last = undefined;
      continue;
    }
    const [x0, x1] = [Math.min(...line.spans.map((span) => span.x0)), Math.max(...line.spans.map((span) => span.x1))];
    const open = out[out.length - 1];
    if (open && last && line.top - last.bottom <= (line.bottom - line.top) * SAME_PASSAGE) {
      Object.assign(open, { x0: Math.min(open.x0, x0), x1: Math.max(open.x1, x1), bottom: line.bottom });
    } else out.push({ x0, x1, top: line.top, bottom: line.bottom });
    last = line;
  }
  return out;
}
