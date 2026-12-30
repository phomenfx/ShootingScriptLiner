import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import type { PageText } from "./findText";
import { NO_SCENE_PAGES, pagesOfScenes, readScriptPlan, scenePages } from "./scenePages";
import type { LineMark, Project } from "./types";

/** A page with its number at the top, and lines of text at these places. The text of a full page runs from 0.1 to 0.9. */
const page = (n: number, lines: [number, string][]): PageText => ({
  lines: [[0.04, `${n}.`] as [number, string], ...lines].map(([top, text]) => ({ text, spans: [{ from: 0, to: text.length, x0: 0.2, x1: 0.6 }], top, bottom: top + 0.02 })),
});

const PAGES = [
  page(1, [[0.1, "INT. HALL - DAY"], [0.3, "Rain."], [0.6, "EXT. ROOF - NIGHT"], [0.88, "Pigeons."]]),
  page(2, [[0.1, "They stay."], [0.88, "And stay."]]),
  page(3, [[0.1, "INT. CELLAR - NIGHT"], [0.28, "A candle."]]),
];

function project(...places: string[]): Project {
  const p = createProject();
  p.scenes = places.map((place) => {
    const [indicator, location, time] = place.split("|") as [string, string, string];
    return { ...createScene({ indicator, location, time }), id: location, shots: [createShot(p)] };
  });
  return p;
}
const three = () => project("INT.|HALL|DAY", "EXT.|ROOF|NIGHT", "INT.|CELLAR|NIGHT");

describe("how long scenes are on the script", () => {
  it("goes from a heading to the next, whatever is lined, without the margins", () => {
    const found = scenePages(three(), readScriptPlan(PAGES));
    expect(Object.fromEntries(found)).toEqual({
      HALL: { eighths: 5, pages: [1] },
      ROOF: { eighths: 11, pages: [1, 2] },
      CELLAR: { eighths: 2, pages: [3] },
    });
    const p = three();
    expect(pagesOfScenes(p, p.scenes, scenePages(p, readScriptPlan(PAGES)))).toBe("2 2/8 pgs");
  });

  it("leaves out the blank rest of a page before a scene that starts a new one", () => {
    const short = [PAGES[0]!, page(2, [[0.1, "They stay."]]), PAGES[2]!];
    expect(scenePages(three(), readScriptPlan(short)).get("ROOF")).toEqual({ eighths: 3, pages: [1, 2] });
  });

  it("ends at a heading whose scene isn't in the list, and follows a scene that is moved", () => {
    const p = project("INT.|CELLAR|NIGHT", "INT.|HALL|DAY");
    const found = scenePages({ ...p, scenes: p.scenes.map((scene, i) => ({ ...scene, number: ["3", "1"][i] })) }, readScriptPlan(PAGES));
    expect(found.get("HALL")?.eighths).toBe(5);
  });

  it("is what the lines cover for a scene the script doesn't have, or a script with no headings", () => {
    expect(readScriptPlan([page(1, [[0.1, "Rain."]])])).toBeNull();
    const p = project("INT.|HALL|DAY");
    expect(pagesOfScenes(p, p.scenes, NO_SCENE_PAGES)).toBe("");
    p.marks = [{ id: "m", kind: "line", page: 1, shotId: p.scenes[0]!.shots[0]!.id, points: [{ x: 1, y: 0 }, { x: 1, y: 396 }] } as unknown as LineMark];
    expect(pagesOfScenes(p, p.scenes, NO_SCENE_PAGES)).toBe("4/8 pgs lined");
  });
});
