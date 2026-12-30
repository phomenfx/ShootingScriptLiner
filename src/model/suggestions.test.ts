import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import { TABLE_COLUMNS } from "./shotTable";
import { planImport } from "./shotImport";
import { BUILT_IN_SUGGESTIONS, defaultsFromProject, rememberingTags, rememberSuggestions, suggestionsFor } from "./suggestions";
import type { Shot } from "./types";

describe("suggestion lists", () => {
  it("use the project's list, else my defaults, else the built-in one", () => {
    const p = createProject();
    expect(suggestionsFor(p, "fps", {})).toEqual(BUILT_IN_SUGGESTIONS.fps);
    expect(suggestionsFor(p, "fps", { fps: ["24"] })).toEqual(["24"]);
    p.settings.suggestions = { fps: ["25"] };
    expect(suggestionsFor(p, "fps", { fps: ["24"] })).toEqual(["25"]);
  });

  it("keep cast with the project, never in my defaults", () => {
    const p = createProject();
    p.settings.suggestions = { cast: ["Alex"], system: ["Sticks"] };
    const mine = defaultsFromProject(p, {});
    expect(mine.cast).toBeUndefined();
    expect(mine.system).toEqual(["Sticks"]);
    expect(suggestionsFor(createProject(), "cast", { cast: ["Leaked"] })).toEqual([]);
  });

  it("add typed values that are new, once", () => {
    const p = createProject();
    const next = rememberSuggestions(p.settings, "props", [], ["Cup", "cup ", "Knife"]);
    expect(next.suggestions?.props).toEqual(["Cup", "Knife"]);
    expect(rememberSuggestions(next, "props", ["Cup", "Knife"], ["knife"])).toBe(next);
  });

  it("offer whoever is in the project as cast, until the last of them is gone", () => {
    const p = createProject();
    const [a, b] = ["a", "b"].map((id) => ({ ...createShot(p), id })) as [Shot, Shot];
    p.scenes = [{ ...createScene(), shots: [a, b] }];
    p.settings.suggestions = { cast: ["Om"], castAdded: ["Nadia"] };
    const cast = TABLE_COLUMNS.find((c) => c.id === "cast")!;
    const type = (shot: Shot, text: string) => rememberingTags(cast.write!(p, shot, text), {});
    const typed = type(b, "Ruth, Omar")(type(a, "Ru; ruth")(p));
    expect(typed.scenes[0]!.shots.map((shot) => shot.cast)).toEqual([["Ru", "ruth"], ["Ruth", "Omar"]]);
    expect(suggestionsFor(typed, "cast", {})).toEqual(["Ru", "ruth", "Omar", "Nadia"]);
    expect(suggestionsFor(type(a, "")(typed), "cast", {})).toEqual(["Ruth", "Omar", "Nadia"]);
  });

  it("add tags typed in the table or imported, keeping my defaults", () => {
    const p = createProject();
    const shot = { ...createShot(p), id: "a" };
    p.scenes = [{ ...createScene(), shots: [shot] }];
    const grip = TABLE_COLUMNS.find((c) => c.id === "grip")!;
    const typed = rememberingTags(grip.write!(p, shot, "Flag; C-stand; flag"), { grip: ["Sandbag"] })(p);
    expect(typed.settings.suggestions).toEqual({ grip: ["Sandbag", "Flag", "C-stand"] });

    const rows = [["Scene", "Shot", "Props"], ["1", "B", "Knife; Phone"]];
    const imported = rememberingTags((q) => planImport(q, rows, ["scene", "shot", "props"], "add").project, {})(typed);
    expect(imported.settings.suggestions).toMatchObject({ grip: ["Sandbag", "Flag", "C-stand"], props: ["Knife", "Phone"] });
  });

  it("don't bring back a value taken off the list while shots still use it", () => {
    const p = createProject();
    const shot = { ...createShot(p), id: "a", stunts: ["Fall"] };
    p.scenes = [{ ...createScene(), shots: [shot] }];
    p.settings.suggestions = { stunts: [] };
    const next = rememberingTags((q) => ({ ...q, name: "New" }), {})(p);
    expect(next.settings.suggestions).toEqual({ stunts: [] });
  });

  it("start LUT empty and remember it, but leave the fixed lists alone", () => {
    const p = createProject();
    const shot = { ...createShot(p), id: "a" };
    p.scenes = [{ ...createScene(), shots: [shot] }];
    expect(suggestionsFor(p, "lut", {})).toEqual([]);
    const write = (id: string, text: string) => TABLE_COLUMNS.find((c) => c.id === id)!.write!(p, shot, text);
    expect(rememberingTags(write("lut", "Kodak 2383"), {})(p).settings.suggestions).toEqual({ lut: ["Kodak 2383"] });
    expect(rememberingTags(write("iso", "640"), {})(p).settings.suggestions).toBeUndefined();
  });
});
