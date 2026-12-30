import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { addCaptionField, moveCaptionField } from "../../model/captions";
import { createProject } from "../../model/defaults";
import { replaceProject } from "../../stores/projectStore";
import { runHook } from "../../test/renderHook";
import { found, saysSo, wordsOf } from "./search";
import { settingsSections } from "./sections";
import { SetRow } from "./SetRow";
import { useSettingsParts } from "./useSettingsParts";

const sections = () => settingsSections(runHook(useSettingsParts));
const finds = (query: string) => found(sections(), wordsOf(query)).flatMap((section) => section.rows.map((row) => `${section.title}: ${row.label}`));

beforeEach(() => replaceProject(createProject()));

describe("Settings", () => {
  it("has its sections in order, with coverage patterns by the suggestions", () => {
    expect(sections().map(({ title }) => title)).toEqual([
      "General", "Shots", "Shoot days", "Columns", "Suggestions", "Coverage patterns", "Captions", "New lines and notes",
      "Appearance", "Page and rulers", "Mouse and touch", "Autosave", "Shortcuts", "Settings file", "About",
    ]);
  });

  it("ties a label to its box, and every box has a name", () => {
    for (const section of sections()) {
      for (const row of section.rows) {
        const html = renderToStaticMarkup(createElement(SetRow, { row, find: [], opened: true }));
        const id = /<label[^>]* for="([^"]+)"/.exec(html)?.[1];
        const boxes = [...html.matchAll(/<(?:input|select)[^>]*>/g)].map(([tag]) => tag);
        const named = (tag: string) => tag.includes("aria-label=") || (id && tag.includes(`id="${id}"`)) || /type="(color|file)"/.test(tag);
        // The rest are inside a label of their own.
        const loose = boxes.filter((tag) => !named(tag) && !new RegExp(`<label[^>]*>\\s*${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(html));
        expect(loose, `${section.title}: ${row.label}`).toEqual([]);
        if (boxes.length === 1 && boxes[0]!.includes("checkbox") && !row.stacked) expect(boxes[0]).toContain(`id="${id}"`);
      }
    }
  });

  it("finds settings by their choices, columns, keys and other words", () => {
    expect(finds("swap")).toEqual(["Appearance: Side panels", "Appearance: In an upright window"]);
    expect(finds("millimeters")).toEqual(["Page and rulers: Units for sizes", "Page and rulers: Ruler unit"]);
    expect(finds("dolly")).toContain("Suggestions: Movement");
    expect(finds("white balance")).toEqual(expect.arrayContaining(["Columns: Camera", "Suggestions: White balance", "Captions: Fields"]));
    expect(finds("ctrl+z")).toContain("Shortcuts: Keys");
    expect(finds("page rulers unit")).toContain("Page and rulers: Ruler unit");
    expect(finds("lunch")).toEqual(["Shoot days: Usual lunch"]);
    expect(finds("nothing like this")).toEqual([]);
  });

  it("opens a folded list only when the word is in it", () => {
    const suggestions = sections().find(({ id }) => id === "suggestions")!;
    const movement = suggestions.rows.find(({ label }) => label === "Movement")!;
    expect(saysSo(["movement"], suggestions, movement)).toBe(true);
    expect(saysSo(["dolly"], suggestions, movement)).toBe(false);
  });
});

describe("the fields of a caption", () => {
  const { fields } = createProject().settings.captions;
  const used = (list = fields) => list.filter((field) => field.print).map((field) => field.id);

  it("are added after the others, with the default divider when there is one", () => {
    expect(used(addCaptionField(fields, "movement"))).toEqual([...used(), "movement"]);
    expect(addCaptionField(fields, "movement", "parens").find((field) => field.id === "movement")).toMatchObject({ print: true, divider: "parens" });
    expect(addCaptionField(fields, "system").find((field) => field.id === "system")!.divider).toBe("brackets");
  });

  it("move among the others", () => {
    expect(used(moveCaptionField(fields, "subject", "type"))).toEqual(["shotNumber", "subject", "type", "additionalInfo"]);
    expect(used(moveCaptionField(fields, "shotNumber", "subject"))).toEqual(["type", "subject", "shotNumber", "additionalInfo"]);
  });
});
