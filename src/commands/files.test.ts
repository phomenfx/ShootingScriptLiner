import { beforeEach, describe, expect, it } from "vitest";
import { setName } from "../model/edits";
import { freshProject, replaceProject, undoProject, useProjectStore } from "../stores/projectStore";
import { nameAfterScript } from "./files";

const name = () => useProjectStore.getState().project.name;

describe("a project's name", () => {
  beforeEach(() => replaceProject(freshProject()));

  it("comes from the script until someone names it, in a step of its own", () => {
    nameAfterScript("The Last Roll v3.PDF");
    expect(name()).toBe("The Last Roll v3");
    nameAfterScript("Other.pdf");
    expect(name()).toBe("The Last Roll v3");
    undoProject();
    expect(name()).toBe("Untitled");
  });

  it("stays when it was typed, or the file has none", () => {
    nameAfterScript(".pdf");
    expect(name()).toBe("Untitled");
    useProjectStore.getState().apply(setName("Mine"));
    nameAfterScript("Script.pdf");
    expect(name()).toBe("Mine");
  });
});
