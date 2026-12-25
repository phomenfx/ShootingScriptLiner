import { describe, expect, it } from "vitest";
import { facedWith, isGrip, LIGHT_TYPES, lightLook, lightType } from "./planLights";
import { planParts } from "./planDrawing";
import { lightTurns, newPlanItem, planHandles } from "./planItems";

const light = (type: string | undefined, beam?: "circle" | "none", rotation = 0) => {
  const item = newPlanItem("light", 1, { x: 100, y: 100 }, []);
  return { ...item, id: "L", rotation, plan: { ...item.plan, light: type, beam } };
};

describe("how a light is drawn", () => {
  it("goes by its type", () => {
    const looks = (...types: string[]) => types.map((type) => lightLook(type, true));
    expect(looks("LED panel", "SkyPanel S60", "Softbox", "Daylight LED panel")).toEqual(["panel", "panel", "softbox", "panel"]);
    expect(looks("LED", "LED Fresnel", "LED tube")).toEqual(["panel", "head", "tube"]);
    expect(looks("Octabox", "Octa 120", "Lantern", "China ball", "Paper lantern")).toEqual(["octabox", "octabox", "lantern", "lantern", "lantern"]);
    expect(looks("Tube", "Astera Titan", "PavoTube")).toEqual(["tube", "tube", "tube"]);
    expect(looks("Bounce", "Ultrabounce 8x8", "4x4 floppy", "Flag", "neg fill")).toEqual(["flat", "flat", "flat", "flat", "flat"]);
    expect(looks("V-flat", "black v flat", "Reflector", "5-in-1", "Silver disc")).toEqual(["vflat", "vflat", "disc", "disc", "disc"]);
    expect(looks("Sunlight", "Daylight", "Practical", "Desk lamp")).toEqual(["sun", "sun", "bulb", "bulb"]);
    expect(looks("1.2K HMI", "Fresnel", "HMI lamp", "PAR", "", "Something else")).toEqual(Array(6).fill("head"));
  });

  it("takes a softbox or octabox, if it is a lamp", () => {
    expect(["HMI", "LED panel", "Practical", undefined].map((type) => lightLook(type, false, "softbox"))).toEqual(Array(4).fill("softbox"));
    expect(["Flag", "Sunlight", "Lantern"].map((type) => lightLook(type, true, "octabox"))).toEqual(["flat", "sun", "lantern"]);
    const hmi = light("HMI");
    const words = planParts({ ...hmi, plan: { ...hmi.plan, label: "Key", modifier: "softbox" } }, "#000000").flatMap((part) => ("text" in part ? [part.text] : []));
    expect(words).toEqual(["Key · HMI + softbox"]);
  });

  it("goes by the type picked for it, or else by its model", () => {
    for (const type of LIGHT_TYPES) expect(lightType({ light: type })).toBe(type);
    const types = (...models: string[]) => models.map((model) => lightType({ models: [model] }));
    expect(types("1.2K HMI", "LiteMat 4", "Astera Titan", "4x4 floppy", "Silver bounce", "Black V-flat", "Softbox")).toEqual(["Lamp", "LED panel", "Tube", "Flag", "Silver bounce", "Black V-flat", "Lamp"]);
    expect(lightType({ light: "Tube", models: ["LiteMat 4"] })).toBe("Tube");
    expect([lightType(undefined), lightType({ models: [] })]).toEqual(["Lamp", "Lamp"]);
    expect([isGrip({ models: ["4x4 floppy"] }), isGrip({ light: "Reflector" }), isGrip({ models: ["HMI"] })]).toEqual([true, true, false]);
  });

  it("is captioned with its model, or else its type", () => {
    const words = (plan: object) => planParts({ ...light(undefined), plan: { label: "Key", ...plan } }, "#000000").flatMap((part) => ("text" in part ? [part.text] : []));
    expect(words({ light: "LED panel", models: ["LiteMat 4", "S60"] })).toEqual(["Key · LiteMat 4, S60"]);
    expect([words({ light: "Tube" }), words({ light: "Lamp" }), words({ label: "Bounce", light: "Bounce" })]).toEqual([["Key · Tube"], ["Key"], ["Bounce"]]);
  });

  it("flags are black, silver boards silver and the rest white", () => {
    expect(["Flag", "Black V-flat", "Silver bounce", "Bounce", undefined].map(facedWith)).toEqual(["black", "black", "silver", "white", "white"]);
  });

  it("a lamp head without its cone is a bulb", () => {
    expect([lightLook("HMI", false), lightLook(undefined, false), lightLook("Tube", false)]).toEqual(["bulb", "bulb", "tube"]);
  });

  it("can be turned when that shows", () => {
    for (const [type, beam, turns] of [["LED panel", "none", true], ["Bounce", "circle", true], ["Practical", "none", false], ["China ball", "circle", false], ["Octabox", "none", true], ["Reflector", "none", true], ["Sunlight", "circle", false], ["Practical", undefined, true]] as const) {
      expect(lightTurns(light(type, beam))).toBe(turns);
      expect(planHandles(light(type, beam), 20).some(({ handle }) => handle.kind === "turn")).toBe(turns);
      const same = JSON.stringify(planParts(light(type, beam, 90), "#000000")) === JSON.stringify(planParts(light(type, beam), "#000000"));
      expect(same).toBe(!turns);
    }
  });
});
