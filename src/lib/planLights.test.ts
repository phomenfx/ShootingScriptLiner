import { describe, expect, it } from "vitest";
import { lightLook } from "./planLights";
import { lightTurns, newPlanItem, planHandles, planParts } from "./planItems";

const light = (type: string | undefined, beam?: "circle" | "none", rotation = 0) => {
  const item = newPlanItem("light", 1, { x: 100, y: 100 }, []);
  return { ...item, id: "L", rotation, plan: { ...item.plan, light: type, beam } };
};

describe("how a light is drawn", () => {
  it("goes by its type", () => {
    const looks = (...types: string[]) => types.map((type) => lightLook(type, true));
    expect(looks("LED panel", "SkyPanel S60", "Softbox", "Daylight LED panel")).toEqual(["panel", "panel", "panel", "panel"]);
    expect(looks("Tube", "Astera Titan", "PavoTube")).toEqual(["tube", "tube", "tube"]);
    expect(looks("Bounce", "Ultrabounce 8x8", "4x4 floppy", "Flag", "neg fill")).toEqual(["bounce", "bounce", "flag", "flag", "flag"]);
    expect(looks("Sunlight", "Daylight", "Practical", "China ball", "Desk lamp")).toEqual(["sun", "sun", "bulb", "bulb", "bulb"]);
    expect(looks("1.2K HMI", "Fresnel", "HMI lamp", "PAR", "", "Something else")).toEqual(Array(6).fill("head"));
  });

  it("a lamp head without its cone is a bulb", () => {
    expect([lightLook("HMI", false), lightLook(undefined, false), lightLook("Tube", false)]).toEqual(["bulb", "bulb", "tube"]);
  });

  it("can be turned when that shows", () => {
    for (const [type, beam, turns] of [["LED panel", "none", true], ["Bounce", "circle", true], ["Practical", "none", false], ["Sunlight", "circle", false], ["Practical", undefined, true]] as const) {
      expect(lightTurns(light(type, beam))).toBe(turns);
      expect(planHandles(light(type, beam), 20).some(({ handle }) => handle.kind === "turn")).toBe(turns);
      const same = JSON.stringify(planParts(light(type, beam, 90), "#000000")) === JSON.stringify(planParts(light(type, beam), "#000000"));
      expect(same).toBe(!turns);
    }
  });
});
