import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import { findShot } from "./edits";
import { withFilmed } from "./filmedColumns";
import { TABLE_COLUMNS } from "./shotTable";
import type { Project, Shot } from "./types";

const shot: Shot = {
  id: "a",
  color: "#000000",
  visible: true,
  status: "shot",
  priority: "normal",
  type: "CU",
  subject: "Ruth",
  own: { cameras: [{ name: "A", lenses: ["50mm"] }] },
  onSet: { cameras: [{ name: "A", lenses: ["85mm"] }], subject: "Ruth" },
};
const start: Project = { ...createProject(), scenes: [{ ...createScene(), shots: [shot] }] };
const column = (id: string) => withFilmed(TABLE_COLUMNS.find((c) => c.id === id)!);
const now = (project: Project) => findShot(project, "a")!;
const read = (project: Project, id: string) => column(id).read(project, now(project).scene, now(project).shot);
const type = (project: Project, id: string, text: string) => column(id).write!(project, now(project).shot, text)(project);

describe("filmed values in the shot list", () => {
  it("take the place of the plan only where they differ", () => {
    expect(read(start, "lens")).toMatchObject({ text: "85mm", planned: "50mm" });
    expect(read(start, "camera").planned).toBeUndefined();
    expect(read(start, "subject").planned).toBeUndefined();
    expect(read(start, "type")).toEqual({ text: "CU" });
  });
  it("are what typing changes, and the plan stays", () => {
    const next = type(start, "lens", "100mm");
    expect(read(next, "lens")).toMatchObject({ text: "100mm", planned: "50mm" });
    expect(now(next).shot.own).toEqual(shot.own);
    expect(now(next).shot.onSet!.cameras).toEqual([{ name: "A", lenses: ["100mm"] }]);
  });
  it("go away when the box is cleared", () => {
    const next = type(start, "lens", "");
    expect(read(next, "lens")).toMatchObject({ text: "50mm" });
    expect(read(next, "lens").planned).toBeUndefined();
    expect(now(next).shot.onSet).toEqual({ subject: "Ruth" });
  });
  it("leave other boxes typing in the plan", () => {
    const next = type(start, "type", "MS");
    expect(now(next).shot.type).toBe("MS");
    expect(now(next).shot.onSet).toEqual(shot.onSet);
  });
  it("say so when something was left out on set", () => {
    const empty = { ...start, scenes: [{ ...start.scenes[0]!, shots: [{ ...shot, onSet: { type: "" } }] }] };
    expect(read(empty, "type")).toMatchObject({ text: "", planned: "CU" });
  });
});
