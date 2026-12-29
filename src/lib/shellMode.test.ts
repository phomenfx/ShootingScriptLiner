import { describe, expect, it } from "vitest";
import { shellMode } from "./panelLayout";

describe("window layouts", () => {
  it("open both panels when wide, one at a time narrower, and slide over when narrowest", () => {
    expect(shellMode(1400, 900)).toBe("wide");
    expect(shellMode(1024, 768)).toBe("compact");
    expect(shellMode(768, 600)).toBe("compact");
    expect(shellMode(700, 400)).toBe("narrow");
  });

  it("put the page over or under the panels when taller than wide", () => {
    expect([shellMode(390, 844), shellMode(768, 1024), shellMode(1024, 1366)]).toEqual(["upright", "upright", "upright"]);
    expect([shellMode(844, 390), shellMode(1366, 768), shellMode(1200, 1900)]).toEqual(["compact", "wide", "wide"]);
  });
});
