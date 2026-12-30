import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import type { Edit } from "./edits";
import { addToDay, dayPlans, itemId, putOnDay, rowOf, shotRows, takeOffDays } from "./schedule";
import { dayColumns, dayColumnUsual, MIXED, rowName, setRowMinutes } from "./scheduleTable";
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
  return Object.fromEntries(dayColumns(project).filter((column) => dayColumnUsual(column.id)).map((column) => [column.id, column.read(project, row.scene!, row).text]));
};
const write = (id: string, columnId: string, text: string) => (project: Project) => dayColumns(project).find((column) => column.id === columnId)!.write!(project, rowOf(project, id)!, text)(project);
const times = (project: Project) => ({ setup: project.scenes[0]!.setups![0]!.minutes, shots: project.scenes[0]!.shots.map((one) => one.estimatedMinutes) });

describe("cells", () => {
  it("say what a setup, a loose shot and a time block are", () => {
    const project = sample();
    expect(cells(project, "a")).toEqual({ start: "8:00 AM", setup: "1-1", description: "Master", pages: "", minutes: "40m", status: "Planned", priority: "Nice to have" });
    expect(cells(project, "c")).toMatchObject({ start: "9:10 AM", setup: "1C", description: "Anna", minutes: "10m" });
    expect(cells(project, "lunch")).toMatchObject({ start: "8:40 AM", setup: "", description: "", minutes: "30m" });
    expect(["a", "c", "lunch"].map((id) => rowName(project, rowOf(project, id)!))).toEqual(["Setup 1-1", "Shot 1C", "Time block"]);
  });

  it("say a scene's whole length only where all of it is", () => {
    const project = sample();
    const real = new Map(["k", "p"].map((id) => [id, { eighths: 11, pages: [1, 2] }]));
    const pages = (p: Project, id: string) => dayColumns(p, 0, real).find((column) => column.id === "pages")!.read(p, rowOf(p, id)!.scene!, rowOf(p, id)!).text;
    expect([pages(project, "a"), pages(project, "c")]).toEqual(["", ""]);
    expect(pages(run(project, putOnDay(["d"], "one")), "d")).toBe("1 3/8");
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
    expect(dayColumns(off).map((column) => column.id).filter(dayColumnUsual)).toEqual(["setup", "description", "status", "priority", "pages"]);
  });

  it("show the calls of the day beside the description, when anyone is needed", () => {
    const ids = dayColumns(sample(), 3).map((column) => column.id);
    expect(ids[ids.indexOf("description") + 1]).toBe("calls");
    expect(dayColumns(sample()).some((column) => column.id === "calls")).toBe(false);
  });
});

describe("the shot list's other columns", () => {
  const read = (project: Project, id: string, columnId: string) => {
    const row = rowOf(project, id)!;
    return dayColumns(project).find((column) => column.id === columnId)!.read(project, row.scene!, row);
  };
  const shots = (project: Project) => project.scenes[0]!.shots;

  it("are the ones the schedule doesn't have already", () => {
    const ids = dayColumns(sample()).map((column) => column.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["type", "cast", "camera", "props"]));
    expect(ids).not.toEqual(expect.arrayContaining(["subject"]));
    expect(ids.at(-1)).toBe("minutes");
  });

  it("read and write the setup's own value in its row, which its shots follow", () => {
    const project = sample();
    expect(read(project, "a", "system")).toMatchObject({ text: "Dolly", inherited: false });
    const next = write("a", "system", "Crane")(project);
    expect(next.scenes[0]!.setups![0]!.defaults.system).toEqual(["Crane"]);
    expect(shots(next)[0]).toBe(shots(project)[0]);
    expect(read(next, `shot:${"a"}`, "system")).toMatchObject({ text: "Crane", inherited: true, from: "setup 1-1" });
  });

  it("say what a setup's shots share or how they differ, and set it for all of them", () => {
    const project = run(sample(), write("shot:a", "type", "WS"), write("shot:a", "cast", "Ana; Ben"), write("shot:b", "cast", "Ben; Cleo"));
    expect(read(project, "a", "type")).toEqual({ text: MIXED, inherited: true });
    expect(read(project, "a", "cast")).toMatchObject({ text: "Ana; Ben; Cleo", inherited: true });
    const same = write("a", "type", "CU")(project);
    expect(shots(same).map((one) => one.type)).toEqual(["CU", "CU", "CU"]);
    expect(read(same, "a", "type").text).toBe("CU");
  });

  it("lose nothing when a cell whose shots differ is left empty", () => {
    const project = run(sample(), write("shot:a", "type", "WS"), write("shot:b", "type", "CU"));
    expect(write("a", "type", " ")(project)).toBe(project);
    expect(shots(write("a", "type", "")(write("a", "type", "MS")(project)))[0]).not.toHaveProperty("type");
  });

  it("are empty for time blocks", () => {
    const project = sample();
    const row = rowOf(project, "lunch")!;
    expect(dayColumns(project).filter((column) => !dayColumnUsual(column.id)).map((column) => column.read(project, row.scene!, row).text).join("")).toBe("");
  });
});

describe("a scene's row", () => {
  it("has its number, heading and time, and nothing to type over", () => {
    const project = run(sample(), putOnDay(["a", "b", "c"], "one", undefined, true));
    expect(cells(project, "scene:a")).toMatchObject({ start: "8:30 AM", setup: "1", description: "INT. KITCHEN - DAY", minutes: "50m" });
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

describe("the time of what is on the schedule again", () => {
  const minutesCell = (project: Project, id: string) => dayColumns(project).find((column) => column.id === "minutes")!.read(project, rowOf(project, id)!.scene!, rowOf(project, id)!);
  /** The setup and the loose shot, on day two as well. */
  const again = () => {
    const project = run(sample(), addToDay(["a", "b", "c"], "two"));
    const [setup, loose] = dayPlans(project)[1]!.rows.map((row) => itemId(row.items[0]!)) as [string, string];
    return { project, setup, loose };
  };

  it("is that of the first time until it gets its own", () => {
    const { project, setup, loose } = again();
    expect(minutesCell(project, setup)).toMatchObject({ text: "40m", inherited: true });
    expect(minutesCell(project, loose)).toMatchObject({ text: "10m", inherited: true });
    const longer = run(project, write("a", "minutes", "60"));
    expect(minutesCell(longer, setup).text).toBe("1h");

    const own = run(project, write(setup, "minutes", "20"), write(loose, "minutes", "5"));
    expect(minutesCell(own, setup)).toMatchObject({ text: "20m", inherited: false });
    expect(shotRows(rowOf(own, setup)!).map((row) => row.minutes)).toEqual([15, 5]);
    expect(dayPlans(own)[1]!.shooting).toBe(25);
    // The first time, the setup and its shots are as they were.
    expect(own.scenes).toBe(project.scenes);
    expect(minutesCell(own, "a").text).toBe("40m");
    expect(run(own, write(setup, "minutes", ""), write(loose, "minutes", "")).days).toEqual(project.days);
  });

  it("can be its own for one shot of a setup", () => {
    const { project, setup } = again();
    const own = run(project, write(`shot:${setup}`, "minutes", "12"));
    expect(shotRows(rowOf(own, setup)!).map((row) => row.minutes)).toEqual([12, 10]);
    expect(minutesCell(own, setup)).toMatchObject({ text: "22m", inherited: false });
  });

  it("stays when the first time is taken off, and isn't handed on", () => {
    const { project, loose } = again();
    const own = run(project, write(loose, "minutes", "5"), takeOffDays(["c"]));
    expect(minutesCell(own, "c")).toMatchObject({ text: "5m", inherited: false });
    const third = run(own, addToDay(["c"], "one"));
    expect(dayPlans(third)[0]!.rows.at(-1)!.minutes).toBe(10);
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
