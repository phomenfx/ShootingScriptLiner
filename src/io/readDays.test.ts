import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createProject, createScene } from "../model/defaults";
import { itemId } from "../model/schedule";
import type { DayItem, Project, SetupDefaults, Shot, ShotOwn } from "../model/types";
import { readProjectFile } from "./projectFiles";
import { datesToDays } from "./readDays";
import { readProjectJson } from "./readProject";
import { serializeProject } from "./writeProject";

type Old = Project & { setupOrder?: string[]; dayStart?: string };

const shot = (id: string, date?: string, setupId?: string): Shot => ({
  id, color: "#000000", visible: true, status: "planned", priority: "nice", ...(setupId ? { setupId } : {}), ...(date === undefined ? {} : { own: { date } as ShotOwn }),
});
const setup = (id: string, date?: string) => ({ id, name: id, defaults: (date ? { date } : {}) as SetupDefaults });
const scene = (id: string, date: string | undefined, shots: Shot[], setups: ReturnType<typeof setup>[] = []) => {
  const made = createScene();
  return { ...made, id, defaults: { ...made.defaults, ...(date ? { date } : {}) }, shots, ...(setups.length > 0 ? { setups } : {}) };
};
const project = (scenes: Project["scenes"], extra: Partial<Old> = {}): Old => ({ ...createProject(), scenes, ...extra });
/** Each day's date, and what is on it. */
const shown = (p: Project) => (p.days ?? []).map((day) => [day.date ?? "", day.items.map(itemId).join(" ")]);
const reopen = (p: Project) => readProjectJson(serializeProject(p));

describe("dates of an older project", () => {
  it("come from the scene, the setup or the shot", () => {
    const old = project([
      scene("s1", "2026-03-02", [shot("a"), shot("b", "2026-03-01"), shot("c", undefined, "x")], [setup("x", "2026-03-03")]),
      scene("s2", undefined, [shot("d"), shot("e", undefined, "y")], [setup("y", "2026-03-02")]),
    ]);
    const next = datesToDays(old);
    expect(shown(next)).toEqual([["2026-03-01", "b"], ["2026-03-02", "a e"], ["2026-03-03", "c"]]);
    expect(JSON.stringify(next.scenes)).not.toContain("date");
    expect(next.scenes[0]!.shots[1]).not.toHaveProperty("own");
  });

  it("are left off a shot whose date was cleared by hand", () => {
    const next = datesToDays(project([scene("s1", "2026-03-02", [shot("a"), shot("b", "")])]));
    expect(shown(next)).toEqual([["2026-03-02", "a"]]);
    expect(next.scenes[0]!.shots[1]).not.toHaveProperty("own");
  });

  it("keep the other values a shot has of its own", () => {
    const own = { ...shot("a", "2026-03-02"), own: { date: "2026-03-02", fps: "48" } as ShotOwn };
    expect(datesToDays(project([scene("s1", undefined, [own])])).scenes[0]!.shots[0]!.own).toEqual({ fps: "48" });
  });

  it("follow the shooting order inside each day, then the script", () => {
    const old = project(
      [
        scene("s1", "2026-03-02", [shot("a"), shot("b", undefined, "x"), shot("c"), shot("d", undefined, "y")], [setup("x"), setup("y")]),
        scene("s2", "2026-03-02", [shot("e", undefined, "z"), shot("f", undefined, "z")], [setup("z")]),
      ],
      { setupOrder: ["z", "y"], dayStart: "07:30" }
    );
    const next = datesToDays(old);
    expect(shown(next)).toEqual([["2026-03-02", "e f d a b c"]]);
    expect(next.days![0]!.call).toBe("07:30");
    expect(next).not.toHaveProperty("setupOrder");
    expect(next).not.toHaveProperty("dayStart");
  });

  it("stay with setups and scenes that have no shots, and with ones whose shots all have their own", () => {
    const old = project([scene("s1", "2026-03-02", []), scene("s2", "2026-03-03", [], [setup("x")]), scene("s3", "2026-03-04", [shot("a", "2026-03-05")])]);
    expect(shown(datesToDays(old))).toEqual([["2026-03-02", "s1"], ["2026-03-03", "x"], ["2026-03-04", ""], ["2026-03-05", "a"]]);
  });

  it("can be any text, as the table let them be", () => {
    expect(shown(datesToDays(project([scene("s1", "Friday", [shot("a")]), scene("s2", "2026-03-02", [shot("b")])])))).toEqual([["2026-03-02", "b"], ["Friday", "a"]]);
  });

  it("are not needed for a shooting order: it becomes a day with no date", () => {
    const scenes = [scene("s1", undefined, [shot("a", undefined, "x"), shot("b"), shot("c", undefined, "x"), shot("d", undefined, "z")], [setup("x"), setup("y"), setup("z")])];
    expect(shown(datesToDays(project(scenes, { setupOrder: ["y", "x"] })))).toEqual([["", "y a c"]]);
    // A start time alone was for every setup, in script order.
    const timed = datesToDays(project(scenes, { dayStart: "06:00" }));
    expect(shown(timed)).toEqual([["", "a c y d"]]);
    expect(timed.days![0]!.call).toBe("06:00");
  });

  it("put the ordered setups that have none on a day after the others", () => {
    const scenes = [scene("s1", undefined, [shot("a", undefined, "x"), shot("b", undefined, "y"), shot("c", undefined, "z")], [setup("x"), setup("y", "2026-03-02"), setup("z")])];
    expect(shown(datesToDays(project(scenes, { setupOrder: ["z", "y", "x"] })))).toEqual([["2026-03-02", "b"], ["", "c a"]]);
  });

  it("make no days when there are none", () => {
    const old = project([scene("s1", undefined, [shot("a", undefined, "x")], [setup("x")])]);
    const next = datesToDays(old);
    expect(next).not.toHaveProperty("days");
    expect(next.scenes).toBe(old.scenes);
  });

  it("give the same days each time, and are not turned twice", () => {
    const old = () => project([scene("s1", "2026-03-02", [shot("a"), shot("b", "2026-03-01")])], { setupOrder: ["x"] });
    const next = datesToDays(old());
    expect(datesToDays(old()).days).toEqual(next.days);
    expect(datesToDays(next)).toEqual(next);
  });
});

describe("saving days", () => {
  const days = (items: unknown[], extra = {}) => ({ ...project([scene("s1", undefined, [shot("a"), shot("b", undefined, "x")], [setup("x"), setup("y")])]), days: [{ id: "one", date: "2026-03-02", call: "07:15", notes: "Quiet street", items, ...extra }] }) as unknown as Project;

  it("writes version 4 only with days, and reads back the same", () => {
    const with_ = days([{ shotId: "b" }, { id: "lunch", reason: "Lunch", minutes: 45 }, { shotId: "a" }, { setupId: "y" }]);
    expect(JSON.parse(serializeProject(with_)).version).toBe(4);
    const back = reopen(with_);
    expect(back.notices).toEqual([]);
    expect(back.project.days).toEqual(with_.days);
    const { days: _none, ...without } = with_;
    expect(JSON.parse(serializeProject(without)).version).toBe(3);
    expect(serializeProject(without)).not.toContain('"days"');
  });

  it("keeps what it doesn't know of a day or an item", () => {
    const newer = days([{ shotId: "a", take: 3 }, { id: "z", kind: "sound", reason: "Room tone", minutes: 5 }], { cast: [{ name: "Ana", call: "06:30" }], location: { name: "Pier" } });
    expect(reopen(newer).project.days).toEqual(newer.days);
  });

  it("says what it leaves out", () => {
    // What came with its scene says so for each of its shots.
    expect(reopen(days([{ setupId: "x", withScene: true }, { shotId: "a", withScene: true }])).project.days![0]!.items).toEqual([{ shotId: "b", withScene: true }, { shotId: "a", withScene: true }]);
    const items: DayItem[] = [{ shotId: "a" }, { shotId: "gone" }, { shotId: "a" }, { setupId: "x" }];
    const { project: back, notices } = reopen(days([...items, "nonsense"]));
    // A setup that has shots is on the day as those.
    expect(shown(back)).toEqual([["2026-03-02", "a b"]]);
    expect(notices).toEqual([
      "Skipped item 2 of shooting day 1: what it stands for is not in the project.",
      "Skipped item 3 of shooting day 1: it is on a day already.",
      "Skipped item 5 of shooting day 1: it is not a record.",
    ]);
  });
});

describe("a time of its own", () => {
  it("is kept when it is a number, and dropped when it isn't", () => {
    const items = [{ shotId: "a" }, { shotId: "a", id: "again", minutes: 15 }, { shotId: "a", id: "third", minutes: "long" }];
    const { project: back } = reopen({ ...project([scene("s1", undefined, [shot("a")])]), days: [{ id: "one", items }] } as unknown as Project);
    expect(back.days![0]!.items).toEqual([{ shotId: "a" }, { shotId: "a", id: "again", minutes: 15 }, { shotId: "a", id: "third" }]);
  });
});

describe("the test project", () => {
  it("opens, saves and opens again the same", async () => {
    const zip = readFileSync("src/test/test_assets/test_project.zip");
    const { json } = await readProjectFile(new File([zip], "test_project.zip"));
    // It has no dates of its own, so give it some.
    const dated = () => {
      const { project: opened, notices } = readProjectJson(json);
      expect(notices).toEqual([]);
      const [first, second] = opened.scenes;
      (first!.defaults as { date?: string }).date = "2026-03-02";
      first!.shots[0]!.own = { ...first!.shots[0]!.own, date: "2026-03-01" } as ShotOwn;
      (second!.defaults as { date?: string }).date = "2026-03-02";
      return opened;
    };
    const converted = datesToDays(dated());
    expect(converted.days!.map((day) => day.date)).toEqual(["2026-03-01", "2026-03-02"]);
    expect(converted.days!.flatMap((day) => day.items)).toHaveLength(converted.scenes.flatMap((s) => s.shots).length);
    expect(datesToDays(dated())).toEqual(converted);
    const back = reopen(converted).project;
    expect(back.days).toEqual(converted.days);
    expect(back.scenes).toEqual(converted.scenes);
  });
});

describe("opening an older project", () => {
  /** A file as version 3 wrote it: dates on the scene, a setup and shots, an order, and when days start. */
  const file = () => {
    const old = project(
      [scene("s1", "2026-03-02", [shot("a"), shot("b", undefined, "x"), shot("c", undefined, "y")], [setup("x"), setup("y")]), scene("s2", undefined, [shot("d", "2026-03-03"), shot("e")])],
      { setupOrder: ["y", "x"], dayStart: "07:00" }
    );
    const { setupOrder, dayStart } = old;
    return JSON.stringify({ ...JSON.parse(serializeProject(old)), version: 3, setupOrder, dayStart });
  };

  it("turns its dates into days, the same each time", () => {
    const json = file();
    const { project: first, notices } = readProjectJson(json);
    expect(notices).toEqual([]);
    expect(shown(first)).toEqual([["2026-03-02", "c b a"], ["2026-03-03", "d"]]);
    expect(readProjectJson(json).project).toEqual(first);
    // Saved and opened again it is the same, and nothing of the old way is left.
    const again = reopen(first).project;
    expect(again.days).toEqual(first.days);
    expect(again.scenes).toEqual(first.scenes);
    expect(serializeProject(first)).not.toMatch(/setupOrder|dayStart/);
  });

  it("keeps the date a line has of its own", () => {
    const raw = JSON.parse(file());
    raw.marks = [{ id: "n", kind: "text", page: 1, x: 1, y: 1, show: true, shotId: "a", own: { date: "2026-04-01" } }];
    expect(readProjectJson(JSON.stringify(raw)).project.marks[0]).toMatchObject({ own: { date: "2026-04-01" } });
  });
});

describe("a day's cast", () => {
  it("comes back as it was saved, without what can't be read", () => {
    const cast = [{ name: "Ana", call: "09:30" }, { name: "Ben", on: false, note: "from a newer app" }];
    const day = { id: "one", items: [], cast: [...cast, { name: "ana", call: "10:00" }, { name: " " }, "Cleo", { name: "Dev", call: "soon", on: "yes" }] };
    expect(reopen(project([], { days: [day as never] })).project.days![0]!.cast).toEqual([...cast, { name: "Dev" }]);
    expect(reopen(project([], { days: [{ id: "one", items: [], cast: "Ana" as never }] })).project.days![0]).not.toHaveProperty("cast");
  });
});
