import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import { findShot } from "./edits";
import { formatClock, parseCellBlock, parseClock, parseMinutes, pasteRows, TABLE_COLUMNS, tableRows } from "./shotTable";
import type { Project } from "./types";

function sample(): Project {
  const project = createProject();
  const scene = createScene({ indicator: "INT.", location: "KITCHEN", time: "DAY" });
  scene.defaults.movement = ["Sticks"];
  scene.defaults.cameras = [{ name: "A", lenses: ["35mm"] }];
  scene.shots = [
    { ...createShot(project), id: "a", type: "WS", subject: "Kitchen", status: "planned" },
    { ...createShot(project), id: "b", type: "CU", subject: "Alice", status: "cut" },
  ];
  project.scenes = [scene];
  return project;
}

const col = (id: string) => TABLE_COLUMNS.find((c) => c.id === id)!;
const shot = (p: Project, id: string) => findShot(p, id)!;

describe("table cells", () => {
  it("shows scene values dim until the shot has its own, and clearing goes back", () => {
    let p = sample();
    const read = () => col("movement").read(p, p.scenes[0]!, shot(p, "a").shot);
    expect(read()).toMatchObject({ text: "Sticks", inherited: true });
    p = col("movement").write!(p, shot(p, "a").shot, "Dolly; Slider")(p);
    expect(read()).toMatchObject({ text: "Dolly; Slider", inherited: false });
    p = col("movement").write!(p, shot(p, "a").shot, "")(p);
    expect(read().inherited).toBe(true);
  });

  it("edits camera names and lenses by position", () => {
    let p = sample();
    p = col("camera").write!(p, shot(p, "a").shot, "A; B")(p);
    p = col("lens").write!(p, shot(p, "a").shot, "24mm + 50mm; 85mm")(p);
    expect(shot(p, "a").shot.own?.cameras).toEqual([
      { name: "A", lenses: ["24mm", "50mm"] },
      { name: "B", lenses: ["85mm"] },
    ]);
  });

  it("reads minutes and status words", () => {
    expect(parseMinutes("1h 10m")).toBe(70);
    expect(parseMinutes("25")).toBe(25);
    let p = sample();
    p = col("status").write!(p, shot(p, "a").shot, "pickup")(p);
    expect(shot(p, "a").shot.status).toBe("pickup");
  });
});

describe("pasting and filters", () => {
  it("fills right and down from the anchor, skips read-only columns and never adds rows", () => {
    const p = sample();
    // Columns run Shot, Size, Angle, Subject.
    const block = parseCellBlock("MS\tLow\tA\nOTS\tHigh\tB\nXX\tC\tD\n");
    const columns = TABLE_COLUMNS.filter((c) => ["shot", "type", "subject", "angle"].includes(c.id));
    const next = pasteRows(block, ["a", "b"], columns, { rowId: "a", columnId: "type" }, (now, id) => findShot(now, id)?.shot)(p);
    expect(shot(next, "a").shot).toMatchObject({ type: "MS", subject: "A", angle: "Low" });
    expect(shot(next, "b").shot).toMatchObject({ type: "OTS", subject: "B", angle: "High" });
    expect(next.scenes[0]!.shots).toHaveLength(2);
  });

  it("reads quoted cells with tabs and line breaks", () => {
    expect(parseCellBlock('"a\tb"\t"line\nbreak"\n')).toEqual([["a\tb", "line\nbreak"]]);
  });

  it("hides filtered shots and counts them", () => {
    const rows = tableRows(sample(), "", [{ field: "status", not: true, value: "cut" }], TABLE_COLUMNS);
    expect(rows[0]!.shots.map((s) => s.id)).toEqual(["a"]);
    expect(rows[0]!.hiddenByFilter).toBe(1);
    expect(tableRows(sample(), "alice", [], TABLE_COLUMNS)[0]!.shots.map((s) => s.id)).toEqual(["b"]);
  });
});

describe("times of day", () => {
  it("are shown on the project's clock", () => {
    const project = createProject();
    const on24 = { ...project, settings: { ...project.settings, general: { ...project.settings.general, clock: "24" as const } } };
    expect([0, 520, 720, 1291, 1500].map((minutes) => formatClock(project, minutes))).toEqual(["12:00 AM", "8:40 AM", "12:00 PM", "9:31 PM", "1:00 AM"]);
    expect([0, 520, 720, 1291, 1500].map((minutes) => formatClock(on24, minutes))).toEqual(["00:00", "08:40", "12:00", "21:31", "01:00"]);
  });

  it("can be typed either way", () => {
    const typed = { "9:30 am": "09:30", "9:30PM": "21:30", "930": "09:30", "930p": "21:30", "21:30": "21:30", "2130": "21:30", "7": "07:00", "12 am": "00:00", "12:15 p.m.": "12:15", "8.45": "08:45" };
    for (const [text, time] of Object.entries(typed)) expect([text, parseClock(text)]).toEqual([text, time]);
    for (const text of ["", "noon", "25:00", "9:75", "13 pm", "0 am"]) expect([text, parseClock(text)]).toEqual([text, undefined]);
  });
});
