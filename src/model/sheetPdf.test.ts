import { describe, expect, it } from "vitest";
import { createProject, createScene, createShot } from "./defaults";
import { createFrame } from "./frames";
import { gearList, readAmount } from "./gearList";
import type { DrawOp, PrintPage } from "./printLayout";
import { DEFAULT_SHEET_PDF, drawnPages, frameGrid, gearLayout, setupTableLayout, turnStoryboard, type SheetPdfOptions } from "./sheetPdf";
import { newPlanItem } from "../lib/planItems";
import { blankSheet } from "./rooms";
import { createSetup } from "./setups";
import { setupColumns } from "./setupTable";
import type { PlanInfo, Project } from "./types";

/** Every character is half the text size wide. */
const extra = { measure: (text: string, size: number) => text.length * size * 0.5 };
const options = (patch: Partial<SheetPdfOptions> = {}): SheetPdfOptions => ({ ...DEFAULT_SHEET_PDF, ...patch });
const texts = (ops: DrawOp[]) => ops.flatMap((o) => (o.op === "text" ? [o.text] : []));
const sheets = (page: PrintPage) => page.ops.flatMap((o) => (o.op === "sheet" ? [o] : []));

/** Two scenes: one with a setup of two shots and a loose shot, one with a shot. */
function sample(): Project {
  const p = createProject();
  p.name = "Test";
  const [one, two] = [createScene(), createScene()];
  const setup = { ...createSetup("Window"), description: "By the window", defaults: { cameras: [{ name: "A", lenses: ["35mm"] }], system: ["Sticks"], lights: ["2x Aputure 600"] } };
  one.heading = { indicator: "INT.", location: "KITCHEN", time: "DAY" };
  one.setups = [setup];
  one.shots = [
    { ...createShot(p), setupId: setup.id, notes: "She looks up" },
    { ...createShot(p), setupId: setup.id, own: { cameras: [{ name: "A", lenses: ["85mm"] }] } },
    { ...createShot(p), own: { lights: ["Aputure 600"], grip: ["C-stand x3"] } },
  ];
  two.shots = [{ ...createShot(p), own: { cameras: [{ name: "B", lenses: ["35mm"] }] } }];
  p.scenes = [one, two];
  p.days = [{ id: "one", date: "2026-03-02", items: one.shots.map((shot) => ({ shotId: shot.id })) }];
  return p;
}

describe("gear list", () => {
  it("reads amounts, and leaves sizes alone", () => {
    expect(readAmount("2x C-stand")).toEqual({ name: "C-stand", amount: 2 });
    expect(readAmount("C-stand x 3")).toEqual({ name: "C-stand", amount: 3 });
    expect(readAmount("4x4 floppy")).toEqual({ name: "4x4 floppy", amount: 1 });
    expect(readAmount("2 x 4 lumber")).toEqual({ name: "2 x 4 lumber", amount: 1 });
  });

  it("adds up each day, with the most needed at once and where", () => {
    const days = gearList(sample());
    expect(days.map((day) => day.day?.date)).toEqual(["2026-03-02", undefined]);
    const [day] = days;
    expect(day).toMatchObject({ setups: 1, shots: 3 });
    const item = (name: string) => day!.items.find((one) => one.name === name);
    expect(day!.items.map((one) => one.kind)).toEqual(["Camera", "Lens", "Lens", "Support", "Light", "Grip"]);
    expect(item("Aputure 600")).toMatchObject({ amount: 2, usedIn: ["Window (1A, 1B)", "1C"] });
    expect(item("C-stand")).toMatchObject({ amount: 3, usedIn: ["1C"] });
    expect(item("85mm")).toMatchObject({ usedIn: ["Window (1A, 1B)"] });
  });

  it("counts the models of the lights on a floor plan", () => {
    const p = sample();
    const light = (id: string, light: string, ...models: string[]) => ({ ...newPlanItem("light", 1, { x: 100, y: 100 }, []), id, plan: { light, models } });
    p.scenes[0]!.setups![0]!.plan = { ...blankSheet(), marks: [light("1", "LED panel", "LiteMat 4"), light("2", "LED panel", "litemat 4"), light("3", "Flag", "4x4 floppy"), light("4", "Lamp", "Aputure 600"), light("5", "Lamp"), light("6", "Sunlight", "Late afternoon")] };
    const gear = () => gearList(p)[0]!.items.filter((one) => ["Light", "Grip"].includes(one.kind)).map((one) => [one.kind, one.name, one.amount]);
    // The setup lists two Aputure 600 and shows one of them on its plan.
    expect(gear()).toEqual([["Light", "Aputure 600", 2], ["Light", "LiteMat 4", 2], ["Grip", "4x4 floppy", 1], ["Grip", "C-stand", 3]]);
    p.settings.fieldsOff = ["grip"];
    expect(gear()).toHaveLength(2);
  });

  it("counts the softboxes and octaboxes on lights", () => {
    const p = sample();
    const light = (id: string, plan: PlanInfo) => ({ ...newPlanItem("light", 1, { x: 100, y: 100 }, []), id, plan });
    p.scenes[0]!.setups![0]!.plan = {
      ...blankSheet(),
      marks: [
        light("1", { light: "Lamp", modifier: "softbox" }),
        light("2", { light: "LED panel", models: ["LiteMat 4"], modifier: "softbox" }),
        light("3", { light: "Lamp", models: ["1.2K HMI"], modifier: "octabox" }),
        light("4", { light: "Lamp", models: ["Chimera"], modifier: "softbox" }),
        light("5", { light: "Flag", modifier: "softbox" }),
      ],
    };
    const names = gearList(p)[0]!.items.filter((one) => one.kind === "Light").map((one) => `${one.amount} ${one.name}`);
    expect(names).toEqual(["1 1.2K HMI", "2 Aputure 600", "1 Chimera", "1 LiteMat 4", "1 Octabox", "2 Softbox"]);
  });

  it("leaves out cut shots, fields that are off and scenes not picked", () => {
    const p = sample();
    p.scenes[0]!.shots[2]!.status = "cut";
    p.settings.fieldsOff = ["system"];
    const names = gearList(p, [p.scenes[0]!.id]).flatMap((day) => day.items.map((one) => one.name));
    expect(names).toEqual(["A", "35mm", "85mm", "Aputure 600"]);
  });

  it("prints a day as a group", () => {
    const layout = gearLayout(sample(), options(), extra);
    expect(texts(layout.pages[0]!)).toEqual(expect.arrayContaining(["Day 1, Mar 2", "Not on a day", "Aputure 600"]));
  });
});

describe("storyboard pages", () => {
  const all = { number: true, details: true, caption: true };
  const grid = (frameColumns: number, frameRows: number, storyboard: "auto" | "landscape" | "portrait", ratio = 9 / 16, has = all) =>
    frameGrid({ paper: "letter", frameColumns, frameRows, direction: { ...options().direction, storyboard } }, ratio, has);

  it("has the columns and rows it is given, whatever is under the frames", () => {
    for (const has of [all, { number: true, details: false, caption: false }, { number: false, details: false, caption: false }])
      for (const ratio of [9 / 16, 1 / 2.39, 3 / 4, 16 / 9]) expect(grid(3, 2, "landscape", ratio, has)).toMatchObject({ landscape: true, cols: 3, rows: 2 });
  });

  it("turns the page so the frames are as big as they can be, when that is left to it", () => {
    expect(grid(3, 2, "auto").landscape).toBe(true);
    expect(grid(2, 3, "auto").landscape).toBe(false);
  });

  it("leaves the frames most of their place, however many there are", () => {
    for (const direction of ["landscape", "portrait"] as const)
      for (let cols = 1; cols <= 6; cols++) for (let rows = 1; rows <= 6; rows++) {
        const { cellH, words, frameW } = grid(cols, rows, direction);
        expect(words.textH).toBeLessThan(cellH * 0.5);
        expect(frameW).toBeGreaterThan(50);
      }
  });

  it("swaps columns and rows when the page is turned, and only then", () => {
    const p = sample();
    p.scenes[0]!.frames = [createFrame()];
    const wide = options({ direction: { ...options().direction, storyboard: "landscape" } });
    expect(turnStoryboard(p, wide, "portrait")).toMatchObject({ direction: { storyboard: "portrait" }, frameColumns: 2, frameRows: 3 });
    expect(turnStoryboard(p, wide, "landscape").frameColumns).toBeUndefined();
    expect(turnStoryboard(p, options(), "landscape").frameColumns).toBeUndefined();
    expect(turnStoryboard(p, options(), "portrait")).toMatchObject({ frameColumns: 2, frameRows: 3 });
    expect(turnStoryboard(p, wide, "auto").frameColumns).toBeUndefined();
  });

  it("prints places left over as empty frames", () => {
    const p = sample();
    p.scenes[0]!.frames = [createFrame(), createFrame()];
    const [page] = drawnPages(p, "storyboard", options(), extra);
    const empty = page!.ops.filter((op) => op.op === "frame");
    expect(empty).toHaveLength(4);
    // The third is beside the second, the same size.
    const [first, second] = sheets(page!);
    expect(empty[0]).toMatchObject({ y: second!.y, w: second!.w });
    expect(empty[0]!.x - second!.x).toBeCloseTo(second!.x - first!.x);
  });

  it("puts so many frames on a page, each scene on a new one, inside the edges", () => {
    const p = sample();
    p.scenes[0]!.frames = [...p.scenes[0]!.shots.map((shot) => createFrame(shot.id)), createFrame(p.scenes[0]!.shots[0]!.id)];
    p.scenes[1]!.frames = [createFrame()];
    const pages = drawnPages(p, "storyboard", options({ frameColumns: 1, frameRows: 2 }), extra);
    expect(pages.map((page) => sheets(page).length)).toEqual([2, 2, 1]);
    expect(texts(pages[0]!.ops)).toEqual(expect.arrayContaining(["1A", "She looks up", "Page 1 of 3"]));
    expect(texts(pages[1]!.ops)).toContain("1A.2");
    for (const page of pages) for (const op of sheets(page)) expect(op.x + op.w).toBeLessThanOrEqual(page.widthPt - 35);
    expect(drawnPages(p, "storyboard", options({ frameColumns: 1, frameRows: 2, sceneOnNewPage: false }), extra).map((page) => sheets(page).length)).toEqual([2, 2, 1]);
    expect(drawnPages(p, "storyboard", options({ sceneOnNewPage: false }), extra)).toHaveLength(1);
    expect(drawnPages(p, "storyboard", options({ sceneIds: [p.scenes[1]!.id] }), extra)).toHaveLength(1);
  });

});

describe("setup sheets", () => {
  it("prints a page for each setup with its values and shots", () => {
    const pages = drawnPages(sample(), "setups", options(), extra);
    expect(pages).toHaveLength(1);
    expect(texts(pages[0]!.ops)).toEqual(expect.arrayContaining(["Setup Window", "By the window", "35mm", "Sticks", "2x Aputure 600", "1A", "1B", "She looks up"]));
    expect(sheets(pages[0]!)).toHaveLength(0);
  });

  it("shows the plan, and a room once before the first of its setups", () => {
    const p = sample();
    const wall = { id: "w", kind: "shape", page: 1, shape: "wall", x: 0, y: 0, widthPt: 100, heightPt: 6, rotation: 0, plan: {} } as never;
    p.rooms = [{ id: "r", name: "Kitchen", sheet: { widthPt: 792, heightPt: 612, marks: [wall] } }];
    p.scenes[0]!.setups = [{ ...p.scenes[0]!.setups![0]!, roomId: "r" }, { ...createSetup("Door"), roomId: "r" }];
    const pages = drawnPages(p, "setups", options({ rooms: true }), extra);
    expect(pages.map((page) => sheets(page)[0]!.ref)).toEqual(["room:r", ...p.scenes[0]!.setups!.map((setup) => `setup:${setup.id}`)]);
    expect(texts(pages[0]!.ops)).toContain("Room: Kitchen");
  });

  it("puts the plan above the rest on an upright page, and nothing past the edges", () => {
    const p = sample();
    const setup = p.scenes[0]!.setups![0]!;
    for (const [widthPt, heightPt] of [[792, 612], [595, 842]] as const) {
      setup.plan = { widthPt, heightPt, marks: [newPlanItem("light", 1, { x: 100, y: 100 }, [])] };
      const [page, ...more] = drawnPages(p, "setups", options({ direction: { ...DEFAULT_SHEET_PDF.direction, setups: "portrait" } }), extra);
      expect(more).toHaveLength(0);
      expect(page).toMatchObject({ widthPt: 612, heightPt: 792 });
      const [plan] = sheets(page!);
      const planBottom = plan!.y + (plan!.w * heightPt) / widthPt;
      expect(plan!.x).toBeGreaterThanOrEqual(36);
      expect(plan!.x + plan!.w).toBeLessThanOrEqual(612 - 35);
      const at = (text: string) => page!.ops.find((op) => op.op === "text" && op.text === text) as Extract<DrawOp, { op: "text" }>;
      for (const text of ["Sticks", "2x Aputure 600", "1A", "1B"]) expect(at(text).y).toBeGreaterThan(planBottom);
    }
  });

  it.each(["landscape", "portrait"] as const)("carries on over the page when a setup has many shots, %s", (setups) => {
    const p = sample();
    const setupId = p.scenes[0]!.setups![0]!.id;
    p.scenes[0]!.shots = Array.from({ length: 80 }, () => ({ ...createShot(p), setupId }));
    const pages = drawnPages(p, "setups", options({ direction: { ...DEFAULT_SHEET_PDF.direction, setups } }), extra);
    expect(pages.length).toBeGreaterThan(1);
    expect(texts(pages[1]!.ops)).toEqual(expect.arrayContaining(["Setup Window (cont.)", "Shot"]));
    for (const page of pages) for (const op of page.ops) if (op.op === "text") expect(op.y).toBeLessThanOrEqual(page.heightPt - 36);
  });
});

describe("page direction", () => {
  it("turns the setup table and gear list", () => {
    const turned = options({ direction: { ...DEFAULT_SHEET_PDF.direction, setupTable: "portrait", gear: "landscape" } });
    const width = (o: SheetPdfOptions) => [setupTableLayout(sample(), o, setupColumns(sample()), {}, extra).pageWidthPt, gearLayout(sample(), o, extra).pageWidthPt];
    expect(width(options())).toEqual([792, 612]);
    expect(width(turned)).toEqual([612, 792]);
  });
});

describe("setup table", () => {
  it("groups by scene, or runs in shooting order", () => {
    const p = sample();
    p.scenes[1]!.setups = [createSetup("Hall")];
    const table = (patch: Partial<SheetPdfOptions>) => texts(setupTableLayout(p, options(patch), setupColumns(p), {}, extra).pages[0]!);
    expect(table({})).toEqual(expect.arrayContaining(["Scene 1   INT. KITCHEN - DAY", "Window", "Hall"]));
    expect(table({ setupOrder: "shooting" })).toContain("Shooting order");
  });
});
