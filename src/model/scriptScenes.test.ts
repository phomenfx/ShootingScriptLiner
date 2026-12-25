import { describe, expect, it } from "vitest";
import { createProject, createShot } from "./defaults";
import type { PageText } from "./findText";
import { sceneNumbers } from "./numbering";
import { findHeadings, planScenes } from "./sceneDetect";
import { addNewScenes } from "./scriptScenes";
import { matchText, readDraft } from "./textMatch";
import type { Project } from "./types";

const page = (...texts: string[]): PageText => ({ lines: texts.map((text, i) => ({ text, spans: [{ from: 0, to: text.length, x0: 0.2, x1: 0.6 }], top: 0.05 + i * 0.02, bottom: 0.065 + i * 0.02 })) });

const HALL = ["INT. HALL - DAY", "Rain hammers the windows while a kettle screams.", "Nobody ever answers that telephone anymore."];
const ROOF = ["EXT. ROOF - NIGHT", "Two pigeons knock together in the dark.", "We should have left before the storm arrived."];
const CELLAR = ["INT. CELLAR - NIGHT", "A single candle gutters beside the coal.", "Somebody has moved every one of the barrels."];
const GARAGE = ["INT. GARAGE - DAY", "Sparks fly under an old motorcycle.", "The radio plays something nobody remembers."];
const number = (n: string, [heading, ...rest]: string[]) => [`${n} ${heading} ${n}`, ...rest];

/** The scene list as detected from the old draft, a shot in each scene, then updated to the new one. */
function update(old: string[][], now: string[][], edit: (p: Project) => void = () => {}) {
  const project = planScenes(createProject(), findHeadings(old), /^\d/.test(old[0]![0]!)).project;
  for (const scene of project.scenes) scene.shots = [createShot(project)];
  edit(project);
  const out = addNewScenes(project, matchText(readDraft([page(...old.flat())]), readDraft([page(...now.flat())])));
  return { added: out.added, list: out.project.scenes.map((scene, i) => `${sceneNumbers(out.project)[i]} ${scene.heading.location}`) };
}

describe("new scenes in an updated script", () => {
  it("go in where the script has them, with its number", () => {
    const [one, two, three] = [number("1", HALL), number("2", ROOF), number("3", CELLAR)];
    expect(update([one, two, three], [one, two, number("2A", GARAGE), three])).toEqual({
      added: ["2A INT. GARAGE - DAY"],
      list: ["1 HALL", "2 ROOF", "2A GARAGE", "3 CELLAR"],
    });
    expect(update([one, two], [one, two]).added).toEqual([]);
  });

  it("don't change the numbers scenes have, when the script was renumbered or has none", () => {
    const renumbered = update([number("1", HALL), number("2", ROOF)], [number("1", HALL), number("2", GARAGE), number("3", ROOF)]);
    expect(renumbered.list).toEqual(["1 HALL", "1A GARAGE", "2 ROOF"]);
    expect(update([HALL, ROOF, CELLAR], [HALL, GARAGE, ROOF, CELLAR]).list).toEqual(["1 HALL", "1A GARAGE", "2 ROOF", "3 CELLAR"]);
    expect(update([HALL, ROOF], [HALL, ROOF, GARAGE]).list).toEqual(["1 HALL", "2 ROOF", "3 GARAGE"]);
  });

  it("leave out scenes with a new heading, taken off the list, or added by hand", () => {
    expect(update([HALL, ROOF, CELLAR], [HALL, ["EXT. TERRACE - DAWN", ...ROOF.slice(1)], CELLAR]).added).toEqual([]);
    expect(update([HALL, ROOF, CELLAR], [HALL, ROOF, CELLAR], (p) => void (p.scenes = p.scenes.toSpliced(1, 1))).added).toEqual([]);
    const byHand = update([number("1", HALL), number("2", ROOF)], [number("1", HALL), number("1A", GARAGE), number("2", ROOF)], (p) => {
      p.scenes = p.scenes.toSpliced(1, 0, { ...structuredClone(p.scenes[0]!), id: "hand", number: "1A" });
    });
    expect(byHand.added).toEqual([]);
  });

  it("aren't looked for in another script altogether", () => {
    expect(update([HALL, ROOF], [GARAGE, CELLAR]).added).toEqual([]);
  });
});
