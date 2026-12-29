import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import type { Edit } from "./edits";
import { addBlock, putOnDay, rowOf, shotRows } from "./schedule";
import { dayColumns, listUnits, rowName, setRowMinutes } from "./scheduleTable";
import type { Project, Shot } from "./types";

const shot = (id: string, setupId?: string, more: Partial<Shot> = {}): Shot => ({ id, color: "#000000", visible: true, status: "planned", priority: "nice", ...(setupId ? { setupId } : {}), ...more });
const block = { id: "lunch", reason: "", minutes: 30 };

/** A kitchen with a and b in setup 1-1 (40 min) and c alone, all on day one with lunch before c. Shot d is on no day. */
function sample(): Project {
  const project = createProject();
  const kitchen = createScene();
  project.scenes = [
    {
      ...kitchen,
      id: "k",
      heading: { ...kitchen.heading, indicator: "INT.", location: "KITCHEN", time: "DAY" },
      setups: [{ id: "x", name: "1-1", description: "Master", minutes: 40, defaults: { system: ["Dolly"] } }],
      shots: [shot("a", "x", { estimatedMinutes: 30 }), shot("b", "x", { estimatedMinutes: 10 }), shot("c", undefined, { type: "CU", subject: "Anna", estimatedMinutes: 10 })],
    },
    { ...createScene(), id: "p", shots: [shot("d")] },
  ];
  project.days = [{ id: "one", date: "2026-03-02", items: [{ shotId: "a" }, { shotId: "b" }, block, { shotId: "c" }] }, { id: "two", items: [] }];
  return project;
}

const run = (project: Project, ...edits: Edit[]) => edits.reduce((p, edit) => edit(p), project);
const cells = (project: Project, id: string) => {
  const row = rowOf(project, id)!;
  return Object.fromEntries(dayColumns(project).map((column) => [column.id, column.read(project, row.scene!, row).text]));
};
const write = (id: string, columnId: string, text: string) => (project: Project) => dayColumns(project).find((column) => column.id === columnId)!.write!(project, rowOf(project, id)!, text)(project);
const times = (project: Project) => ({ setup: project.scenes[0]!.setups![0]!.minutes, shots: project.scenes[0]!.shots.map((one) => one.estimatedMinutes) });

describe("cells", () => {
  it("say what a setup, a loose shot and a time block are", () => {
    const project = sample();
    expect(cells(project, "a")).toEqual({ start: "8:00 AM", setup: "1-1", description: "Master", pages: "", gear: "Dolly", minutes: "40m", status: "Planned", priority: "Nice to have" });
    expect(cells(project, "c")).toMatchObject({ start: "9:10 AM", setup: "1C", description: "Anna", minutes: "10m" });
    expect(cells(project, "lunch")).toMatchObject({ start: "8:40 AM", setup: "", description: "", gear: "", minutes: "30m" });
    expect(["a", "c", "lunch"].map((id) => rowName(project, rowOf(project, id)!))).toEqual(["Setup 1-1", "Shot 1C", "Time block"]);
  });

  it("write to what the row is of", () => {
    const project = run(sample(), write("a", "description", "Wide"), write("c", "description", "Ben"), write("lunch", "description", " Lunch "));
    expect(project.scenes[0]!.setups![0]!.description).toBe("Wide");
    expect(project.scenes[0]!.shots[2]!.subject).toBe("Ben");
    expect(cells(project, "lunch").description).toBe("Lunch");
  });

  it("leave times out when estimates are not used", () => {
    const project = sample();
    const off = { ...project, settings: { ...project.settings, fieldsOff: ["estimatedMinutes" as const] } };
    expect(dayColumns(off).map((column) => column.id)).toEqual(["setup", "description", "status", "priority", "pages", "gear"]);
  });
});

describe("a scene's row", () => {
  it("has its number, heading and time, and nothing to type over", () => {
    const project = run(sample(), putOnDay(["a", "b", "c"], "one", undefined, true));
    expect(cells(project, "scene:a")).toMatchObject({ start: "8:30 AM", setup: "1", description: "INT. KITCHEN - DAY", gear: "", minutes: "50m" });
    expect(rowName(project, rowOf(project, "scene:a")!)).toBe("Scene 1");
    expect(run(project, write("scene:a", "description", "Other"), write("scene:a", "minutes", "5"))).toBe(project);
  });
});

describe("a row's time", () => {
  const set = (project: Project, id: string, minutes: number | undefined) => setRowMinutes(rowOf(project, id)!, minutes)(project);

  it("belongs to the setup, the shot or the time block", () => {
    expect(times(set(sample(), "a", 55))).toEqual({ setup: 55, shots: [30, 10, 10] });
    expect(times(set(sample(), "a", undefined))).toEqual({ setup: undefined, shots: [30, 10, 10] });
    expect(times(set(sample(), "c", 25))).toEqual({ setup: 40, shots: [30, 10, 25] });
    expect(rowOf(set(sample(), "lunch", 45), "lunch")!.minutes).toBe(45);
    const project = sample();
    expect(set(project, "lunch", undefined)).toBe(project);
  });

  it("leaves the setup's other days as they are", () => {
    const split = run(sample(), putOnDay(["b"], "two"));
    const project = set(split, "b", 20);
    expect(times(project)).toEqual({ setup: 50, shots: [30, 20, 10] });
    expect([rowOf(project, "a")!.minutes, rowOf(project, "b")!.minutes]).toEqual([30, 20]);
    expect(set(split, "b", undefined)).toBe(split);
  });

  it("goes to the shots when the setup has no time of its own", () => {
    const split = run(sample(), putOnDay(["b"], "two"));
    const { minutes: _none, ...setup } = split.scenes[0]!.setups![0]!;
    const loose = { ...split, scenes: [{ ...split.scenes[0]!, setups: [setup] }, split.scenes[1]!] };
    expect(times(set(loose, "b", 20))).toEqual({ setup: undefined, shots: [30, 20, 10] });
    expect(times(set(loose, "b", undefined))).toEqual({ setup: undefined, shots: [30, undefined, 10] });
  });
});

describe("status and priority", () => {
  const of = (project: Project) => project.scenes[0]!.shots.map((one) => one.status);

  it("are the shot's own, and what a setup's shots share", () => {
    const project = write("c", "status", "Filmed")(sample());
    expect(of(project)).toEqual(["planned", "planned", "shot"]);
    expect([cells(project, "a").status, cells(project, "c").status]).toEqual(["Planned", "Filmed"]);
  });

  it("are set for every shot of a setup's row", () => {
    const project = write("a", "status", "Cut")(sample());
    expect(of(project)).toEqual(["cut", "cut", "planned"]);
  });

  it("say Mixed when a setup's shots differ, which is not a value to paste", () => {
    const project = sample();
    project.scenes[0]!.shots[1]!.priority = "must";
    expect(cells(project, "a").priority).toBe("Mixed");
    expect(write("c", "priority", "Mixed")(project).scenes).toEqual(project.scenes);
  });

  it("are empty for a time block", () => {
    expect(cells(sample(), "lunch").status).toBe("");
  });
});

describe("a shot shown under its setup", () => {
  const minutesOf = (project: Project, at: number) => dayColumns(project).find((column) => column.id === "minutes")!.read(project, project.scenes[0]!, shotRows(rowOf(project, "a")!)[at]!);

  it("has its own number, words and share of the time", () => {
    const project = sample();
    const row = shotRows(rowOf(project, "a")!)[1]!;
    expect(rowName(project, row)).toBe("Shot 1B");
    expect(minutesOf(project, 1)).toMatchObject({ text: "10m", inherited: false });
    const longer = setRowMinutes(rowOf(project, "a")!, 80)(project);
    expect(minutesOf(longer, 1)).toMatchObject({ text: "20m", inherited: true });
  });

  it("changes the setup's time by as much as its own", () => {
    const project = sample();
    const longer = setRowMinutes(shotRows(rowOf(project, "a")!)[1]!, 25)(project);
    expect(times(longer)).toEqual({ setup: 55, shots: [30, 25, 10] });
    expect(minutesOf(longer, 1)).toMatchObject({ text: "25m", inherited: false });
  });
});

describe("the list beside the schedule", () => {
  const listed = (...args: Parameters<typeof listUnits>) => listUnits(...args).map(({ number, units, items }) => [number, units.map((unit) => `${unit.kind} ${unit.name}`).join(", "), items.join(" ")]);

  it("has each scene's setups, then its loose shots", () => {
    expect(listed(sample())).toEqual([["1", "setup 1-1, shot 1C", "a b c"], ["2", "shot 2A", "d"]]);
    expect(listed(sample(), "anna")).toEqual([["1", "shot 1C", "a b c"]]);
  });

  it("has a setup's shots in it, or only those that match a search", () => {
    const inside = (search: string) => listUnits(sample(), search).flatMap(({ units }) => units.map((unit) => `${unit.name}: ${unit.shots.map((one) => one.name).join(" ")}`));
    expect(inside("")).toEqual(["1-1: 1A 1B", "1C: ", "2A: "]);
    expect(inside("master")).toEqual(["1-1: 1A 1B"]);
  });

  it("can show only what is on no day", () => {
    expect(listed(sample(), "", true)).toEqual([["2", "shot 2A", "d"]]);
    const project = run(sample(), addBlock("two", { ...block, id: "move" }));
    const off = { ...project, days: project.days!.map((day) => ({ ...day, items: day.items.filter((item) => !("shotId" in item) || item.shotId !== "b") })) };
    expect(listed(off, "", true)).toEqual([["1", "setup 1-1", "b"], ["2", "shot 2A", "d"]]);
  });
});
