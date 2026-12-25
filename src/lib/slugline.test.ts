import { describe, expect, it } from "vitest";
import { splitSlugline } from "./slugline";

describe("slugline", () => {
  it("splits a leading indicator and a trailing time", () => {
    expect(splitSlugline("INT. BEDROOM - DAY")).toEqual({
      indicator: "INT.",
      location: "BEDROOM",
      timeOfDay: "DAY",
    });
    expect(splitSlugline("ext. STREET - NIGHT")).toEqual({
      indicator: "EXT.",
      location: "STREET",
      timeOfDay: "NIGHT",
    });
    expect(splitSlugline("INT./EXT. CAR - DAY")).toEqual({
      indicator: "INT./EXT.",
      location: "CAR",
      timeOfDay: "DAY",
    });
    expect(splitSlugline("Entry Room")).toEqual({
      indicator: "",
      location: "Entry Room",
      timeOfDay: "",
    });
  });
});
