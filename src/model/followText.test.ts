import { describe, expect, it } from "vitest";
import { createProject } from "./defaults";
import type { PageText } from "./findText";
import { followText } from "./followText";
import { matchText, readDraft } from "./textMatch";
import type { LineMark, Mark, Project } from "./types";

const PAGE = 792;
/** Pages of 40 text lines, 14 pt apart from 80 pt down, under a page number. */
function pages(script: string[]): PageText[] {
  const out: PageText[] = [];
  for (let at = 0; at < script.length; at += 40) {
    const line = (text: string, y: number) => ({ text, spans: [{ from: 0, to: text.length, x0: 0.2, x1: 0.6 }], top: y / PAGE, bottom: (y + 11) / PAGE });
    out.push({ lines: [line(`${out.length + 1}.`, 40), ...script.slice(at, at + 40).flatMap((text, i) => (text ? [line(text, 80 + i * 14)] : []))] });
  }
  return out;
}
const y = (i: number) => 80 + (i % 40) * 14;

const NOUNS = "lamp river guitar window engine candle ladder mirror ticket harbor violin blanket compass orchard thunder pocket saddle lantern bucket curtain".split(" ");
const VERBS = "drops lifts paints hides follows breaks carries watches repairs forgets".split(" ");
/** Two scenes of thirty lines, no two alike. */
const script = Array.from({ length: 60 }, (_, i) =>
  i === 0 ? "INT. KITCHEN - DAY" : i === 30 ? "EXT. HARBOR - NIGHT" : `Someone ${VERBS[i % 10]} the ${NOUNS[i % 20]} beside a ${NOUNS[(i * 7 + 3 + Math.floor(i / 20)) % 20]}`
);

const line = (id: string, from: number, to: number, more: Partial<LineMark> = {}): LineMark =>
  ({ id, kind: "line", page: Math.floor(from / 40) + 1, shotId: id, points: [{ x: 90, y: y(from) }, { x: 90, y: y(to) + 11 }], stroke: {}, start: {}, end: {}, caption: { show: true }, ...more }) as unknown as LineMark;

function run(next: string[], marks: Mark[], from = script) {
  const [old, now] = [pages(from), pages(next)];
  const project: Project = { ...createProject(), marks };
  const sizes = (list: PageText[]) => list.map(() => ({ heightPt: PAGE }));
  const out = followText(project, matchText(readDraft(old), readDraft(now)), sizes(old), sizes(now), old.map((_, i) => Math.min(i + 1, now.length)));
  return { ...out, where: out.marks.map((mark) => [mark.page, ...(mark.kind === "line" ? mark.points.map((p) => Math.round(p.y)) : [])]) };
}
const added = (at: number, count: number) => [...script.slice(0, at), ...Array.from({ length: count }, (_, i) => `Entirely fresh writing ${i} arrives unexpectedly`), ...script.slice(at)];

describe("lines that follow the text", () => {
  it("leaves everything alone when the text is the same", () => {
    const marks = [line("a", 3, 9), line("b", 31, 45, { points: [{ x: 90, y: y(31) }, { x: 90, y: PAGE - 18 }], marginContinuation: "bottom" }), line("c", 40, 45, { shotId: "b", points: [{ x: 90, y: 18 }, { x: 90, y: y(45) + 11 }], marginContinuation: "top" })];
    const out = run(script, marks);
    expect(out.marks.every((mark, i) => mark === marks[i])).toBe(true);
    expect([out.moved, out.check]).toEqual([0, []]);
  });

  it("moves with text pushed down, and gets longer when text is added inside", () => {
    expect(run(added(2, 5), [line("a", 3, 9)]).where).toEqual([[1, y(8), y(14) + 11]]);
    expect(run(added(6, 5), [line("a", 3, 9)]).where).toEqual([[1, y(3), y(14) + 11]]);
  });

  it("tells shots whose text changed from those that only moved", () => {
    const revised = (next: string[], from = script) => run(next, [line("a", 3, 8), line("b", 12, 20)], from).revised;
    expect(revised(script)).toEqual([]);
    // Above both: they only move down, also over the end of the page.
    expect(revised(added(1, 25))).toEqual([]);
    expect(revised(added(15, 2))).toEqual(["b"]);
    expect(revised([...script.slice(0, 5), ...script.slice(6)])).toEqual(["a"]);
    expect(revised(script.map((text, i) => (i === 14 ? text.replace(/the \w+/, "the parachute") : text)))).toEqual(["b"]);
    // A break in the middle of a speech is not a change.
    expect(revised([...script.slice(0, 6), "(MORE)", "ANNA (CONT'D)", ...script.slice(6)])).toEqual([]);
  });

  it("splits a line that crosses a page now, and joins it again when it fits", () => {
    const split = run(added(2, 5), [line("a", 32, 38)]);
    expect(split.where).toEqual([[1, y(37), PAGE - 18], [2, 18, y(43) + 11]]);
    expect(split.marks.map((mark) => (mark as LineMark).marginContinuation)).toEqual(["bottom", "top"]);
    expect(split.marks.map((mark) => (mark as LineMark).shotId)).toEqual(["a", "a"]);

    const back = run(script, split.marks, added(2, 5));
    expect(back.where).toEqual([[1, y(32), y(38) + 11]]);
    expect((back.marks[0] as LineMark).marginContinuation).toBeUndefined();
  });

  it("keeps what it can't place, and says why", () => {
    const gone = [...script.slice(0, 10), ...script.slice(14)];
    const out = run(gone, [line("a", 10, 13), line("b", 8, 12), line("c", 15, 20)]);
    expect(out.check.map((item) => item.id)).toEqual(["a", "b"]);
    expect(out.marks[0]).toMatchObject({ page: 1, points: [{ y: y(10) }, { y: y(13) + 11 }] });
    // The start of b is still there: it ends where its text ends now.
    expect(out.where.slice(1)).toEqual([[1, y(8), y(9) + 11], [1, y(11), y(16) + 11]]);
  });

  it("follows a scene that moved, and small mistakes of text recognition", () => {
    const swapped = [...script.slice(30), ...script.slice(0, 30)].map((text) => text.replace("Someone", "Sorneone").replace("lamp", "1amp"));
    expect(run(swapped, [line("a", 3, 9)]).where).toEqual([[1, y(33), y(39) + 11]]);
  });

  it("takes notes along with the text beside them", () => {
    const note = { id: "n", kind: "text", page: 1, x: 400, y: y(12) + 9, show: true, style: { sizePt: 10 } } as unknown as Mark;
    expect(run(added(2, 5), [note]).marks[0]).toMatchObject({ page: 1, x: 400, y: y(17) + 9 });
  });
});
