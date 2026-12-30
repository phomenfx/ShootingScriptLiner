import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import { setupColumns } from "./setupTable";
import type { CameraRow, Project, Scene } from "./types";

const lensOf = (own: CameraRow[] | undefined, ...shots: (CameraRow[] | undefined)[]) => {
  const base = createProject();
  const scene: Scene = {
    ...createScene(),
    setups: [{ id: "x", name: "1-1", defaults: own ? { cameras: own } : {} }],
    shots: shots.map((cameras) => ({ ...createShot(base), setupId: "x", ...(cameras && { own: { cameras } }) })),
  };
  const project: Project = { ...base, scenes: [scene] };
  return setupColumns(project).find((column) => column.id === "lens")!.read(project, scene, scene.setups![0]!);
};
const a = (...lenses: string[]) => [{ name: "A", lenses }];

describe("a setup's lenses", () => {
  it("are its own while its shots follow it", () => {
    const { text, from } = lensOf(a("50mm"), undefined, undefined);
    expect([text, from]).toEqual(["50mm", undefined]);
    expect(lensOf(a("50mm")).text).toBe("50mm");
  });

  it("are every lens its shots use, once each", () => {
    const { text, inherited, from } = lensOf(a("50mm"), undefined, a("85mm"), a("85mm"), a("50mm", "100mm"));
    expect(text).toMatch(/50mm.*85mm.*100mm/);
    expect(text.match(/85mm/g)).toHaveLength(1);
    expect([inherited, from]).toEqual([true, "its shots"]);
  });

  it("come from its shots when it has none", () => {
    expect(lensOf(undefined, a("35mm"), a("85mm")).text).toMatch(/35mm.*85mm/);
  });

  it("stay with their camera", () => {
    const text = lensOf([...a("50mm"), { name: "B", lenses: ["85mm"] }], undefined, [{ name: "B", lenses: ["135mm"] }]).text;
    expect(text.indexOf("50mm")).toBeLessThan(text.indexOf("85mm"));
    expect(text).toContain("135mm");
  });
});
