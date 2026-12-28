import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import { createFrame } from "./frames";
import { checkProject } from "./projectCheck";
import { searchAll } from "./searchAll";
import { createSetup } from "./setups";
import type { Mark, Project, Shot } from "./types";

function make(shots: Partial<Shot>[]): Project {
  const p = createProject();
  const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
  scene.shots = shots.map((shot, i) => ({ ...createShot(p), id: `s${i}`, ...shot }));
  p.scenes = [scene];
  p.script = { fileName: "x.pdf", pageCount: 1, pages: [{ widthPt: 612, heightPt: 792, rotation: 0 }], fingerprint: "" };
  return p;
}
const line = (id: string, shotId?: string) => ({ id, kind: "line", page: 1, shotId, points: [], caption: {} }) as unknown as Mark;
const found = (p: Project) => Object.fromEntries(checkProject(p).map((group) => [group.id, group.items.map((item) => item.label)]));

describe("project check", () => {
  it("lists shots with no line and lines with no shot", () => {
    const p = make([{}, {}, { status: "cut" }]);
    p.marks = [line("l1", "s0"), line("l2"), line("l3", "gone")];
    expect(found(p)).toEqual({ lines: ["1B"], unlinked: ["Line on page 1", "Line on page 1"] });
  });

  it("asks for setups, times, days and frames only once they are used", () => {
    const p = make([{}, {}]);
    p.marks = [line("l1", "s0"), line("l2", "s1")];
    expect(found(p)).toEqual({});
    const setup = createSetup("1-1");
    p.scenes[0]!.setups = [setup, createSetup("1-2")];
    p.scenes[0]!.shots[0] = { ...p.scenes[0]!.shots[0]!, setupId: setup.id, estimatedMinutes: 10 };
    p.days = [{ id: "one", items: [{ shotId: "s0" }] }];
    p.scenes[0]!.frames = [createFrame("s0"), createFrame()];
    expect(found(p)).toEqual({ setups: ["1B"], emptySetups: ["Setup 1-2"], times: ["1B"], days: ["1B"], frames: ["Frame 1A", "Frame not linked"], looseFrames: ["Frame not linked 1"] });
  });

  it("counts a setup's time for its shots", () => {
    const p = make([{ setupId: "x" }]);
    p.marks = [line("l1", "s0")];
    p.scenes[0]!.setups = [{ ...createSetup("1-1"), id: "x", minutes: 30 }];
    expect(found(p)).toEqual({});
  });
});

describe("search everything", () => {
  it("finds scenes, shots, setups and notes, a number first", () => {
    const p = make([{ type: "WS", subject: "Anna", notes: "see 1B" }, { type: "CU", subject: "Ben" }]);
    p.scenes[0]!.setups = [{ ...createSetup("1-1"), description: "Hall side" }];
    p.marks = [{ id: "n", kind: "text", page: 3, text: "Check the hall" } as unknown as Mark];
    const labels = (q: string) => searchAll(p, q).map((group) => [group.label, ...group.hits.map((hit) => hit.label)]);
    expect(labels("1b")).toEqual([["Shots", "1B  CU Ben", "1A  WS Anna"]]);
    expect(labels("hall")).toEqual([["Setups", "1-1  Hall side"], ["Notes on the script", "Check the hall"]]);
    expect(labels("cu ben")).toEqual([["Shots", "1B  CU Ben"]]);
    expect(labels("kitchen")).toEqual([["Scenes", "Scene 1  INT. KITCHEN - DAY"]]);
    expect(labels("  ")).toEqual([]);
  });
});
