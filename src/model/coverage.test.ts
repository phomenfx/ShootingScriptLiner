import { describe, expect, it } from "vitest";
import { hasSceneText, openPassages, sceneText } from "./coverage";
import { createProject, createScene, createShot } from "./defaults";
import type { PageText } from "./findText";
import type { Mark, Project } from "./types";

/** Lines 12 pt apart on a 792 pt page, from the top. A blank string is an empty line. */
const page = (texts: string[]): PageText => ({
  lines: texts.flatMap((text, i) => (text ? [{ text, spans: [{ from: 0, to: text.length, x0: 0.2, x1: 0.6 }], top: (i * 12 + 1) / 792, bottom: (i * 12 + 11) / 792 }] : [])),
});
const TITLE = page(["MY FILM", "", "Written by someone"]);
const ONE = page(["1.", "", "INT. KITCHEN - DAY", "", "She walks in.", "She sits.", "", "ANNA", "Hello.", "", "CUT TO:"]);
const TWO = page(["2.", "", "(CONTINUED)", "He leaves."]);

function project(lines: { page: number; from: number; to: number; shotId?: string }[]): Project {
  const p = createProject();
  const scene = createScene();
  scene.shots = [{ ...createShot(p), id: "a" }, { ...createShot(p), id: "b", visible: false }];
  p.scenes = [scene];
  p.script = { fileName: "x.pdf", pageCount: 3, pages: [1, 2, 3].map(() => ({ widthPt: 612, heightPt: 792, rotation: 0 })), fingerprint: "" };
  p.marks = lines.map((line, i) => ({ id: `m${i}`, kind: "line", page: line.page, shotId: line.shotId ?? "a", points: [{ x: 90, y: line.from }, { x: 90, y: line.to }] }) as unknown as Mark);
  return p;
}
const text = sceneText([TITLE, ONE, TWO]);

describe("coverage check", () => {
  it("checks what is said and done in scenes, and nothing else", () => {
    expect(text.map((lines) => lines.map((line) => line.text))).toEqual([[], ["She walks in.", "She sits.", "ANNA", "Hello."], ["He leaves."]]);
    expect(hasSceneText([TITLE])).toBe(false);
  });

  it("marks passages with no line, joined where the text runs on", () => {
    const open = openPassages(project([]), 2, text[1]!);
    expect(open.map((box) => [Math.round(box.top * 792), Math.round(box.bottom * 792)])).toEqual([[49, 71], [85, 107]]);
  });

  it("leaves out what a line runs past, and splits a passage around it", () => {
    expect(openPassages(project([{ page: 2, from: 40, to: 110 }]), 2, text[1]!)).toEqual([]);
    expect(openPassages(project([{ page: 2, from: 60, to: 98 }]), 2, text[1]!)).toHaveLength(2);
    // On another page it covers nothing here.
    expect(openPassages(project([{ page: 3, from: 0, to: 792 }]), 2, text[1]!)).toHaveLength(2);
  });

  it("ignores lines of hidden shots", () => {
    expect(openPassages(project([{ page: 2, from: 40, to: 110, shotId: "b" }]), 2, text[1]!)).toHaveLength(2);
  });
});
