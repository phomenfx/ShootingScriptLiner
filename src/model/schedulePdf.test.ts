import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import { ALL_LEVELS } from "./levels";
import type { DrawOp } from "./printLayout";
import { DEFAULT_SCHEDULE_PDF, daysToPrint, scheduleColumns, scheduleLayout, type SchedulePdfOptions } from "./schedulePdf";
import type { Project, Shot } from "./types";

const measure = (text: string, size: number) => text.length * size * 0.5;
const shot = (id: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#ff0000", visible: true, status: "planned", priority: "nice", ...more });

/** Day 1 has two shots with Anna, and Ben in the second, with lunch between them. Day 2 has nothing, and day 3 has a shot. */
function sample(): Project {
  const project = createProject();
  project.name = "Film";
  project.scenes = [{ ...createScene(), id: "k", color: "#00ff00", shots: [shot("a", { cast: ["Anna"], estimatedMinutes: 30 }), shot("b", { cast: ["Anna", "Ben"], estimatedMinutes: 45 }), shot("c", { cast: ["Ben"], estimatedMinutes: 10 })] }];
  project.days = [
    { id: "one", date: "2026-03-02", call: "08:00", cast: [{ name: "Ben", call: "09:30" }], items: [{ shotId: "a" }, { id: "l", reason: "Lunch", minutes: 60 }, { shotId: "b" }] },
    { id: "two", items: [] },
    { id: "three", items: [{ shotId: "c" }] },
  ];
  return project;
}

const columns = (project: Project, ids: string[]) => scheduleColumns(project).filter(({ id }) => ids.includes(id));
const print = (project: Project, options: Partial<SchedulePdfOptions> = {}, ids = ["setup", "start", "minutes", "description", "calls"]) =>
  scheduleLayout(project, { ...DEFAULT_SCHEDULE_PDF, ...options }, columns(project, ids), {}, ALL_LEVELS, { measure });
const words = (ops: DrawOp[]) => ops.flatMap((op) => (op.op === "text" ? [op.text] : []));

describe("the schedule as pages", () => {
  it("has a page for each day with something on it, or for the day chosen", () => {
    const project = sample();
    expect(daysToPrint(project).map(({ day }) => day.id)).toEqual(["one", "three"]);
    const { pages } = print(project);
    expect(pages).toHaveLength(2);
    expect(words(pages[0]!).join(" ")).toMatch(/Day 1.*8:00 AM to 10:15 AM/);
    expect(words(pages[1]!).join(" ")).toContain("Day 3");
    expect(print(project, { dayId: "three" }).pages).toHaveLength(1);
    // A day chosen in another project is not in this one.
    expect(print(project, { dayId: "gone" }).pages).toHaveLength(2);
  });

  it("names who is needed with their call, over a bar for as long as they are there", () => {
    const [first] = print(sample()).pages;
    expect(words(first!)).toEqual(expect.arrayContaining(["Anna", "Ben", "8:00 AM", "9:30 AM"]));
    const bars = first!.filter((op) => op.op === "fill" && [0.25, 0.8].includes(op.gray));
    // Anna works, waits through lunch and works; Ben is in one.
    expect(bars.map((op) => op.op === "fill" && op.gray)).toEqual([0.25, 0.8, 0.25, 0.25]);
  });

  it("leaves out time blocks and colors when asked, but keeps the times", () => {
    const [first] = print(sample(), { blocks: false, colors: false }).pages;
    expect(words(first!)).not.toContain("Lunch");
    expect(words(first!)).toContain("9:30 AM");
    expect(first!.some((op) => op.op === "fill" && op.color)).toBe(false);
    expect(words(print(sample()).pages[0]!)).toContain("Lunch");
  });

  it("says when the day wraps, and nothing of being late", () => {
    const said = words(print(sample()).pages[0]!).join(" ");
    expect(said).toMatch(/Wrap 10:15 AM/);
    expect(said).not.toMatch(/behind|ahead|late/i);
  });

  it("carries a long day over, with its names again", () => {
    const project = sample();
    project.scenes[0]!.shots = Array.from({ length: 90 }, (_, i) => shot(`s${i}`, { cast: ["Anna"], estimatedMinutes: 5 }));
    project.days = [{ id: "one", items: project.scenes[0]!.shots.map(({ id }) => ({ shotId: id })) }];
    const { pages } = print(project);
    expect(pages.length).toBeGreaterThan(1);
    expect(words(pages[1]!)).toContain("Anna");
    expect(words(pages[1]!).join(" ")).toContain("(cont.)");
  });

  it("turns names that are too long for their place, and has none without the column", () => {
    const project = sample();
    project.scenes[0]!.shots[0]!.cast = Array.from({ length: 14 }, (_, i) => `Somebody with a long name ${i}`);
    expect(print(project).pages[0]!.some((op) => op.op === "text" && op.up)).toBe(true);
    expect(words(print(project, {}, ["setup", "start"]).pages[0]!).join(" ")).not.toContain("Somebody");
  });
});
