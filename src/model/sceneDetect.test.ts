import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import { sceneNumbers } from "./numbering";
import { findHeadings, parseSceneHeading, planScenes, sceneAt } from "./sceneDetect";

describe("reading scene headings", () => {
  it("splits a heading into indicator, location and time", () => {
    expect(parseSceneHeading("INT. KITCHEN - DAY")).toEqual({ heading: { indicator: "INT.", location: "KITCHEN", time: "DAY" } });
    expect(parseSceneHeading("2. EXT. STREET – NIGHT")).toEqual({ number: 2, label: "2", heading: { indicator: "EXT.", location: "STREET", time: "NIGHT" } });
    expect(parseSceneHeading("12A INT./EXT. CAR - MOVING - CONTINUOUS 12A")).toEqual({
      number: 12,
      label: "12A",
      heading: { indicator: "INT./EXT.", location: "CAR - MOVING", time: "CONTINUOUS" },
    });
    expect(parseSceneHeading("I/E VAN - LATER")?.heading.indicator).toBe("I/E");
    expect(parseSceneHeading("EST. CITY SKYLINE")?.heading).toEqual({ indicator: "EST.", location: "CITY SKYLINE", time: "" });
  });

  it("ignores action lines and words that only begin like a heading", () => {
    expect(parseSceneHeading("Interior shots are hard.")).toBeNull();
    expect(parseSceneHeading("INT. Alice walks in.")).toBeNull();
    expect(parseSceneHeading("EXTRA CREDIT")).toBeNull();
    expect(parseSceneHeading("INT.")).toBeNull();
  });
});

describe("placing found headings", () => {
  it("makes a blank scene 1 when the script starts at scene 2", () => {
    const found = findHeadings([["", "2. INT. KITCHEN - DAY", "Alice cooks."], ["3. EXT. GARDEN - DAY"]]);
    const plan = planScenes(createProject(), found);
    expect(plan.project.scenes.map((s) => s.heading.location)).toEqual(["", "KITCHEN", "GARDEN"]);
    expect(plan).toMatchObject({ filled: 2, blanks: 1, kept: 0 });
  });

  it("puts unnumbered headings in order and keeps scenes that already have a heading", () => {
    const project = createProject();
    project.scenes = [createScene({ indicator: "INT.", location: "OFFICE", time: "DAY" }), createScene()];
    const plan = planScenes(project, findHeadings([["INT. HALL - NIGHT", "EXT. ROOF - NIGHT", "INT. STAIRS - NIGHT"]]));
    expect(plan.project.scenes.map((s) => s.heading.location)).toEqual(["OFFICE", "ROOF", "STAIRS"]);
    expect(plan).toMatchObject({ filled: 2, kept: 1, blanks: 0 });
  });

  it("puts a scene added to an unnumbered script where the script has it", () => {
    const lines = ["INT. HALL - DAY", "EXT. ROOF - NIGHT", "INT. HALL - DAY", "INT. CELLAR - NIGHT"];
    const first = planScenes(createProject(), findHeadings([lines])).project;
    // One heading was changed by hand; it still belongs to the same place.
    first.scenes[1]!.heading.location = "ROOFTOP";
    const plan = planScenes(first, findHeadings([[...lines.slice(0, 2), "INT. GARAGE - DAY", ...lines.slice(2)]]));
    expect(plan.project.scenes.map((s) => s.heading.location)).toEqual(["HALL", "ROOFTOP", "GARAGE", "HALL", "CELLAR"]);
    expect(plan).toMatchObject({ filled: 1, added: 1, kept: 4 });
    expect(sceneNumbers(plan.project)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("gives an added scene a letter when later scenes have shots, so they keep their numbers", () => {
    const first = planScenes(createProject(), findHeadings([["INT. HALL - DAY", "EXT. ROOF - NIGHT"]])).project;
    first.scenes[1]!.shots = [createShot(first)];
    const add = (...lines: string[]) => sceneNumbers(planScenes(first, findHeadings([lines])).project);
    expect(add("INT. HALL - DAY", "INT. GARAGE - DAY", "INT. SHED - DAY", "EXT. ROOF - NIGHT")).toEqual(["1", "1A", "1B", "2"]);
    expect(add("INT. GARAGE - DAY", "INT. HALL - DAY", "EXT. ROOF - NIGHT", "INT. SHED - DAY")).toEqual(["A1", "1", "2", "3"]);
  });

  it("skips unnumbered matches when the script numbers its scenes", () => {
    const found = findHeadings([["TEST SCRIPT", "INT. LOCATION - DAY"], ["1. INT. LOCATION - DAY", "2. EXT. LOCATION - CONTINUOUS"]]);
    const plan = planScenes(createProject(), found);
    expect(plan.used.map((h) => h.number)).toEqual([1, 2]);
    expect(plan.project.scenes).toHaveLength(2);
  });
});

describe("using the script's scene numbers", () => {
  it("types each printed number onto its scene, with no blank scenes for gaps", () => {
    const found = findHeadings([["3. INT. HALL - DAY", "3A INT. HALL - LATER"], ["7. EXT. ROOF - NIGHT"]]);
    const plan = planScenes(createProject(), found, true);
    expect(plan.project.scenes.map((s) => s.number)).toEqual(["3", "3A", "7"]);
    expect(plan.blanks).toBe(0);
    expect(plan.filled).toBe(3);
  });

  it("puts a number that is new between the scenes it is between in the script", () => {
    const first = planScenes(createProject(), findHeadings([["6. INT. HALL - DAY", "7. EXT. ROOF - NIGHT"]]), true).project;
    const plan = planScenes(first, findHeadings([["6. INT. HALL - DAY", "6A. INT. GARAGE - DAY", "7. EXT. ROOF - NIGHT"]]), true);
    expect(plan.project.scenes.map((s) => s.number)).toEqual(["6", "6A", "7"]);
    expect(plan).toMatchObject({ filled: 1, added: 1, kept: 2 });
  });
});

describe("the scene at a place on the script", () => {
  const line = (text: string, top: number) => ({ text, top, bottom: top + 0.015, spans: [] });
  const found = findHeadings([[line("FADE IN:", 0.05), line("INT. HALL - DAY", 0.1), line("EXT. ROOF - NIGHT", 0.5)], [line("They run.", 0.1), line("INT. STAIRS - NIGHT", 0.4)]]);
  const project = planScenes(createProject(), found).project;
  const at = (page: number, y: number) => project.scenes.indexOf(sceneAt(project, found, page, y)!);

  it("is that of the last heading above it, on its page or one before", () => {
    expect([at(1, 0.3), at(1, 0.6), at(2, 0.1), at(2, 0.7), at(3, 0.1)]).toEqual([0, 1, 1, 2, 2]);
  });

  it("counts a line started a little over the heading, and one over the first", () => {
    expect([at(1, 0.485), at(1, 0.45), at(1, 0.02)]).toEqual([1, 0, 0]);
  });

  it("is unknown without headings", () => {
    expect(sceneAt(project, [], 1, 0.3)).toBeUndefined();
  });
});
