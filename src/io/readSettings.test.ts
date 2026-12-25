import { describe, expect, it } from "vitest";
import { DEFAULT_SHEET_PDF } from "../model/sheetPdf";
import { readSettings } from "./readSettings";

describe("page directions in a project", () => {
  const read = (sheetPdf: object) => readSettings({ exportChoices: { sheetPdf } }).exportChoices!.sheetPdf!;

  it("prints projects from before there was a choice as they did", () => {
    expect(read({ paper: "a4" })).toEqual({ ...DEFAULT_SHEET_PDF, paper: "a4" });
  });

  it("keeps what was picked, and leaves out what can't be", () => {
    expect(read({ direction: { storyboard: "portrait", setups: "auto", gear: "sideways", setupTable: "portrait" } }).direction).toEqual({
      storyboard: "portrait",
      setups: "landscape",
      setupTable: "portrait",
      gear: "portrait",
    });
  });
});
