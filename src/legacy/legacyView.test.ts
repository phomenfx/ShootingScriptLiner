import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "../model/defaults";
import { updateScene } from "../model/edits";
import type { LineMark, Project } from "../model/types";
import { getLineDisplayLabel } from "../lib/annotationUtils";
import { cloneMark } from "../model/edits";
import { legacyLine, lineToV2, toLegacyProject } from "./legacyView";

/** Two scenes with a shot each, and a line on the second scene's shot. */
function sample(own?: LineMark["own"]): { project: Project; line: LineMark } {
  const base = createProject();
  const [first, second] = [createScene(), createScene()];
  first.shots = [{ ...createShot(base), id: "a", type: "WS" }];
  second.shots = [{ ...createShot(base), id: "b", type: "CU" }];
  const d = base.settings.markDefaults.line;
  const line: LineMark = {
    id: "line", kind: "line", page: 1, shotId: "b", points: [{ x: 100, y: 100 }, { x: 100, y: 400 }],
    stroke: { ...d.stroke }, start: { ...d.start }, end: { ...d.end }, caption: { ...d.caption, show: true }, ...(own ? { own } : {}),
  };
  return { project: { ...base, scenes: [first, second], marks: [line] }, line };
}
const captionOf = (project: Project) => {
  const drawn = toLegacyProject(project);
  const [line] = drawn.annotations;
  if (line?.kind !== "line") throw new Error("no line");
  return getLineDisplayLabel(line, drawn);
};

describe("captions on the page", () => {
  for (const [what, own] of [["a line that follows its shot", undefined], ["a line with a field of its own", { type: "ECU" }]] as const) {
    it(`keeps up when an earlier scene is given a number: ${what}`, () => {
      const { project } = sample(own);
      expect(captionOf(project)).toMatch(/^2A/);
      const renumbered = updateScene(project.scenes[0]!.id, (scene) => ({ ...scene, number: "7" }))(project);
      expect(captionOf(renumbered)).toMatch(/^8A/);
    });
  }

  it("keeps up with the scene's heading on a line with a field of its own", () => {
    const { project } = sample({ type: "ECU" });
    const fields = project.settings.captions.fields.map((field) => (field.id === "location" ? { ...field, print: true } : field));
    const shown = { ...project, settings: { ...project.settings, captions: { ...project.settings.captions, fields } } };
    captionOf(shown);
    const moved = updateScene(shown.scenes[1]!.id, (scene) => ({ ...scene, heading: { ...scene.heading, location: "KITCHEN" } }))(shown);
    expect(captionOf(moved)).toContain("KITCHEN");
  });
});

describe("a line drawn and put back", () => {
  it("comes back the same, with the parts the drawing shape has no room for", () => {
    const { project, line } = sample();
    const rich: LineMark = {
      ...cloneMark(line) as LineMark, id: "line", points: [{ x: 100, y: 100 }, { x: 120, y: 200 }, { x: 100, y: 400 }],
      stroke: { pattern: "wavy", widthPt: 3, amplitudePct: 140 }, segments: [null, null], smooth: true, locked: true, level: 2,
      outline: { color: "#ffffff", widthPt: 1 },
    };
    expect(lineToV2(legacyLine(rich, project), project, rich)).toEqual(rich);
  });
});
