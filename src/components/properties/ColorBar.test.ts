import { beforeEach, describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "../../model/defaults";
import { replaceProject, useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { applyColor, selectedColors } from "./ColorBar";

const now = () => useProjectStore.getState().project;
const colors = () => now().scenes.flatMap((scene) => scene.shots.map((shot) => shot.color));

describe("the color bar", () => {
  beforeEach(() => {
    const project = createProject();
    const scene = { ...createScene(), id: "scene", color: "#333333", setups: [{ id: "x", name: "1-1", defaults: {} }] };
    scene.shots = [
      { ...createShot(project), id: "a", color: "#111111", followsColor: undefined },
      { ...createShot(project), id: "b", color: "#222222", followsColor: undefined },
    ];
    replaceProject({ ...project, scenes: [scene] });
    useSessionStore.getState().clearSelection();
  });

  it("shows the colors of what is selected", () => {
    const of = (kind: "shot" | "scene" | "setup", ids: string[]) => selectedColors(now(), { kind, ids });
    expect(of("shot", ["b"])).toEqual(["#222222"]);
    expect(of("shot", ["a", "b"])).toEqual(["#111111", "#222222"]);
    expect(of("scene", ["scene"])).toEqual(["#333333"]);
    expect(of("setup", ["x"])).toEqual(["#333333"]);
    expect(of("setup", ["gone"])).toEqual([]);
    expect(selectedColors(now(), null)).toEqual([]);
  });

  it("recolors the selection and leaves the color for new shots", () => {
    const before = now().settings.general.newShotColor;
    useSessionStore.getState().select("shot", "a");
    applyColor("#43A047");
    expect(colors()).toEqual(["#43A047", "#222222"]);
    expect(now().settings.general.newShotColor).toBe(before);
  });

  it("sets the color for new shots when nothing is selected", () => {
    applyColor("#1E88E5");
    expect(colors()).toEqual(["#111111", "#222222"]);
    expect(now().settings.general.newShotColor).toBe("#1E88E5");
  });
});
