import { describe, expect, it } from "vitest";
import { createProject, createScene } from "./defaults";
import { DEFAULT_EXPORTS, EXPORTS, nothingFor, readExportChoices } from "./exports";
import { DEFAULT_SHEET_PDF, framePages } from "./sheetPdf";
import type { Frame } from "./types";

const frame = (id: string): Frame => ({ id, marks: [] }) as unknown as Frame;
const measure = (text: string, size: number) => text.length * size * 0.5;

describe("the export window", () => {
  it("says why there is nothing to export in a new project", () => {
    const project = createProject();
    project.scenes = [];
    for (const { id } of EXPORTS) expect(nothingFor(project, id), id).toMatch(/\.$/);
  });

  it("reads saved choices, with the defaults for what came later", () => {
    expect(readExportChoices(undefined)).toEqual({});
    const read = readExportChoices({ shotListPdf: { paper: "a4" }, linedPdf: 3, other: {} });
    expect(read).toEqual({ shotListPdf: { ...DEFAULT_EXPORTS.shotListPdf, paper: "a4" } });
  });

  it("reads the frames on a page of older saves as columns and rows", () => {
    const sheet = (saved: object) => readExportChoices({ sheetPdf: saved }).sheetPdf!;
    expect(sheet({ framesPerPage: 6 })).toEqual(DEFAULT_EXPORTS.sheetPdf);
    expect(sheet({ framesPerPage: 6, direction: { storyboard: "portrait" } })).toMatchObject({ frameColumns: 2, frameRows: 3 });
    expect(sheet({ framesPerPage: 1 })).toMatchObject({ frameColumns: 1, frameRows: 1 });
    expect(sheet({ frameColumns: 5, frameRows: 40 })).toMatchObject({ frameColumns: 5, frameRows: 2 });
  });
});

describe("frames on their printed pages", () => {
  const project = createProject();
  project.scenes = [{ ...createScene(), id: "k", frames: ["a", "b", "c"].map(frame) }, { ...createScene(), id: "l", frames: [frame("d")] }, { ...createScene(), id: "m" }];
  project.looseFrames = [frame("loose")];
  const pages = (more = {}) => framePages(project, { ...DEFAULT_SHEET_PDF, frameColumns: 1, frameRows: 2, ...more }, { measure });

  it("has them in order, a scene to a page, without those in no scene", () => {
    expect(pages().map(({ sceneId, places }) => [sceneId, places.map(({ frame: { id } }) => id).join()])).toEqual([["k", "a,b"], ["k", "c"], ["l", "d"]]);
  });

  it("runs scenes on when asked, and then no page is one scene's", () => {
    expect(pages({ sceneOnNewPage: false }).map(({ sceneId, places }) => [sceneId, places.length])).toEqual([[undefined, 2], [undefined, 2]]);
  });

  it("keeps every frame on its page, and off the others", () => {
    const [{ widthPt, heightPt, places }] = pages({ frameColumns: 3, sceneOnNewPage: false }) as [ReturnType<typeof pages>[number]];
    for (const { x, y, w, h } of places) expect(x >= 0 && y >= 0 && x + w <= widthPt && y + h <= heightPt).toBe(true);
    for (const [i, one] of places.entries()) for (const other of places.slice(i + 1)) expect(one.x + one.w <= other.x || other.x + other.w <= one.x || one.y + one.h <= other.y || other.y + other.h <= one.y).toBe(true);
  });
});
