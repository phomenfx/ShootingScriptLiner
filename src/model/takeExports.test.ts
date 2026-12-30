import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import { findShot, updateShot, type Edit } from "./edits";
import { TABLE_LOOK } from "./sheetPdf";
import { dayReport, takesSheet } from "./takeExports";
import { addTake, nextSound, nextTake, setOnSet, setTake } from "./takes";
import type { Project, Shot } from "./types";

const shot = (id: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...more });

/** Day 1 has a, b and c. Shot a has two takes on cameras A and B, and c one of no camera. There is a room tone too. */
function sample(): Project {
  const project = createProject();
  project.name = "Film";
  project.scenes = [
    {
      ...createScene(),
      id: "k",
      setups: [{ id: "x", name: "1-1", defaults: { cameras: [{ name: "A", lenses: ["35mm"] }, { name: "B", lenses: ["85mm", "100mm"] }] } }],
      shots: [shot("a", { setupId: "x", type: "WS", subject: "Anna", status: "shot" }), shot("b", { type: "CU" }), shot("c")],
    },
  ];
  project.days = [{ id: "one", date: "2026-03-02", items: [{ shotId: "a" }, { shotId: "b" }, { shotId: "c" }] }];
  const last = (p: Project) => p.takes!.at(-1)!;
  const shoot =
    (id: string): Edit =>
    (p) =>
      addTake(nextTake(p, findShot(p, id)!, "one", "2026-03-02"))(p);
  return [
    shoot("a"),
    (p: Project) => setTake(last(p).id, { cameras: last(p).cameras.map((camera) => ({ ...camera, roll: `${camera.name}001`, clip: "C001" })), rating: "best", seconds: 77, issues: ["Focus", "Boom"], note: 'Said "go"' })(p),
    shoot("a"),
    shoot("c"),
    (p: Project) => addTake({ ...nextSound(p, "1", "one", "2026-03-02"), name: "Room tone", soundFile: "T9" })(p),
    setOnSet("a", "continuity", "Cup left"),
  ].reduce((p, edit) => edit(p), project);
}

const texts = (project: Project, dayId: string | undefined) => dayReport(project, dayId, TABLE_LOOK, { measure: (text) => text.length }).pages.flat().flatMap((op) => (op.op === "text" ? [op.text] : []));

describe("the takes as a sheet", () => {
  const records = (project: Project) => {
    const [heads, ...rows] = takesSheet(project);
    return rows.map((row) => Object.fromEntries(row.map((cell, i) => [heads![i]!, cell])));
  };

  it("has a row for every take, with columns for each camera", () => {
    const [first, second, third, sound] = records(sample());
    expect(first).toMatchObject({ Day: "Day 1", Date: "2026-03-02", Scene: "1", Setup: "1-1", Slate: "1A", Shot: "1A", Take: "1", Rating: "Best", "Camera 1": "A", "Roll 1": "A001", "Clip 1": "C001", "Lens 1": "35mm", "Camera 2": "B", "Roll 2": "B001", "Lens 2": "85mm + 100mm", Length: "00:01:17", Issues: "Focus; Boom", Note: 'Said "go"', Description: "WS Anna" });
    expect(second).toMatchObject({ Take: "2", "Clip 1": "C002", "Clip 2": "C002", Rating: "", Length: "", Note: "" });
    expect(third).toMatchObject({ Slate: "1C", "Camera 1": "", "Camera 2": "" });
    expect(sound).toMatchObject({ Slate: "Room tone", Shot: "", Take: "", "Sound file": "T9", Description: "Sound only" });
  });

  it("keeps what was on the slate when shots are numbered anew, and has no columns that are off", () => {
    const project = sample();
    project.scenes[0]!.shots.reverse();
    project.settings = { ...project.settings, fieldsOff: ["iso"] };
    expect(records(project)[0]).toMatchObject({ Slate: "1A", Shot: "1C" });
    expect(takesSheet(project)[0]).not.toContain("ISO");
    expect(takesSheet({ ...createProject() })).toHaveLength(1);
  });
});

describe("a day's report", () => {
  it("lists what was filmed with its takes, what wasn't, and the sound", () => {
    const all = texts(sample(), "one");
    expect(all).toEqual(expect.arrayContaining(["Filmed", "Not finished", "Not reached today", "1B, CU", "Sound only", "1 shot · 2 takes", "Best", "1:17", "Room tone"]));
    expect(all.join(" ")).toContain("To match: Cup left");
    expect(all.join(" ")).not.toMatch(/behind|ahead|late/i);
    expect(all).not.toContain("Cut");
  });

  it("has a shot on the day it was filmed, though it was planned for another", () => {
    const project = sample();
    project.days = [{ id: "one", items: [] }, { id: "two", items: [{ shotId: "a" }] }];
    expect(texts(project, "one")).toContain("1A");
    const moved = updateShot("a", (one) => ({ ...one, status: "planned" }))(project);
    expect(texts(moved, "two")).toEqual(expect.arrayContaining(["Not reached today", "1A, WS Anna"]));
  });
});
