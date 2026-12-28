import { describe, expect, it } from "vitest";
import { addCoverage, BUILT_IN_PATTERNS, patternOf, patternText, peopleIn, plannedShots, readPattern, speakersByScene } from "./coveragePatterns";
import { createProject, createScene, createShot } from "./defaults";
import type { PageText } from "./findText";

const page = (texts: string[]): PageText => ({
  lines: texts.flatMap((text, i) => (text ? [{ text, spans: [{ from: 0, to: text.length, x0: 0.2, x1: 0.6 }], top: (i * 12 + 1) / 792, bottom: (i * 12 + 11) / 792 }] : [])),
});
const pattern = BUILT_IN_PATTERNS[1]!;

describe("coverage patterns", () => {
  it("makes a shot of everyone, one of each person, and the insert", () => {
    expect(plannedShots(pattern, ["Anna", "Ben"])).toEqual([
      { type: "WS", people: ["Anna", "Ben"] },
      { type: "MCU", people: ["Anna"] },
      { type: "MCU", people: ["Ben"] },
      { type: "Insert", people: [] },
    ]);
    expect(plannedShots(pattern, []).map((s) => s.type)).toEqual(["WS", "MCU", "Insert"]);
  });

  it("adds them after the shots there are, and reads a pattern back from them", () => {
    const p = createProject();
    const scene = createScene();
    scene.shots = [createShot(p)];
    p.scenes = [scene];
    const after = addCoverage(scene.id, plannedShots(pattern, ["Anna", "Ben"]))(p).scenes[0]!;
    expect(after.shots).toHaveLength(5);
    expect(after.shots[1]).toMatchObject({ type: "WS", subject: "Anna, Ben", cast: ["Anna", "Ben"] });
    expect(new Set(after.shots.map((s) => s.id)).size).toBe(5);
    expect(patternOf(after, "Mine")).toEqual({ name: "Mine", shots: pattern.shots });
    // What an insert shows is no person.
    after.shots[4] = { ...after.shots[4]!, subject: "The letter" };
    expect(patternOf(after, "Mine")!.shots[2]).toEqual({ type: "Insert", who: "none" });
  });

  it("is written as text and read back", () => {
    for (const one of BUILT_IN_PATTERNS) expect(readPattern(patternText(one))).toEqual(one);
    expect(readPattern("no colon")).toBeUndefined();
    expect(readPattern("Name: ")).toBeUndefined();
  });

  it("finds who speaks in each scene", () => {
    const p = createProject();
    p.scenes = [createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" }), createScene({ indicator: "EXT.", location: "STREET", time: "NIGHT" })];
    const pages = [
      page(["INT. KITCHEN - DAY", "", "ANNA walks in.", "", "ANNA", "Hello.", "", "MR. O'NEIL (V.O.)", "(quietly)", "Go.", "", "INSERT - THE LETTER", "", "It is old.", "", "ANNA (CONT'D)", "Why?", "", "CUT TO:", "", "EXT. STREET - NIGHT", "", "BEN", "STOP!", "", "He runs.", "", "It rains.", "", "Nobody comes."]),
      page(["CARL", "Wait."]),
    ];
    const found = speakersByScene(p, pages);
    expect(found.get(p.scenes[0]!.id)).toEqual(["Anna", "Mr. O'Neil"]);
    expect(found.get(p.scenes[1]!.id)).toEqual(["Ben", "Carl"]);
  });

  it("tells apart two people speaking side by side", () => {
    const p = createProject();
    p.scenes = [createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" })];
    const one = page(["INT. KITCHEN - DAY", "", "ANNA BEN", "Hello. Hi."]);
    one.lines[1]!.spans = [{ from: 0, to: 4, x0: 0.2, x1: 0.25 }, { from: 5, to: 8, x0: 0.6, x1: 0.64 }];
    expect(speakersByScene(p, [one]).get(p.scenes[0]!.id)).toEqual(["Anna", "Ben"]);
  });

  it("writes names as the cast list has them, each once", () => {
    const scene = createScene();
    scene.shots = [{ ...createShot(createProject()), cast: ["anna"] }];
    expect(peopleIn(scene, ["Anna", "Ben"], ["ANNA"])).toEqual(["ANNA", "Ben"]);
  });
});
