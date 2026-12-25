import { describe, expect, it } from "vitest";
import { compareScripts, pageSimilarity, withoutHeaders } from "./scriptCompare";

const page = (tag: string) => Array.from({ length: 6 }, (_, i) => `${tag} line ${i}`);

describe("comparing an updated script", () => {
  it("scores pages by shared lines", () => {
    expect(pageSimilarity(["a", "b"], ["a", "b"])).toBe(1);
    expect(pageSimilarity(["a", "b"], ["a", "c"])).toBe(0.5);
  });

  it("keeps marks on their page when a page is added before them", () => {
    const old = [page("A"), page("B"), page("C")];
    const updated = [page("A"), page("NEW"), page("B"), page("C")];
    const c = compareScripts(old, updated);
    expect(c.pageMap).toEqual([1, 3, 4]);
    expect(c.added).toEqual([2]);
    expect(c.changed).toEqual([2]);
    expect(c.removed).toEqual([]);
  });

  it("points out a changed page and follows a removed one", () => {
    const b2 = [...page("B").slice(0, 5), "a rewritten line"];
    const c = compareScripts([page("A"), page("B"), page("C"), page("D")], [page("A"), b2, page("D")]);
    expect(c.pageMap).toEqual([1, 2, 3, 3]);
    expect(c.changed).toEqual([2]);
    expect(c.removed).toEqual([3]);
  });

  it("doesn't count a new draft name or moved page numbers as changes", () => {
    const draft = (name: string, pages: string[][]) => pages.map((lines, i) => [`${name} ${i + 1}.`, ...lines]);
    const old = draft("White draft", [page("A"), page("B"), page("C"), page("D")]);
    const b2 = [...page("B").slice(0, 5), "a rewritten line"];
    const c = compareScripts(old, draft("Blue Rev. 3/4/27", [page("A"), b2, page("NEW"), page("C"), page("D")]));
    expect(c.changed).toEqual([2, 3]);
    expect(c.added).toEqual([3]);
    expect(c.pageMap).toEqual([1, 2, 4, 5]);
  });

  it("only takes out headers and page numbers, not script text", () => {
    const body = ["LOREM (CONT'D)", "Lorem ipsum.", "1 INT. KITCHEN - DAY", "Dolor sit.", "CUT TO:"];
    const pages = [1, 2, 3].map((n) => ["Lorem Ipsum", ...body, `- ${n} -`]);
    expect(withoutHeaders(pages)).toEqual([body, body, body]);
    // The same words in the middle of a page stay, and so does a line on one page only.
    expect(withoutHeaders([["12A.", "Once", "Blue draft", "x", "y"], ["13.", "Else", "Blue draft", "z", "w"], ["14.", "More", "Blue draft", "u", "v"]])).toEqual([
      ["Once", "Blue draft", "x", "y"],
      ["Else", "Blue draft", "z", "w"],
      ["More", "Blue draft", "u", "v"],
    ]);
  });

  it("keeps a character's name that lands at the top of several pages", () => {
    const body = ["ANNA", "Lorem ipsum.", "BEN", "Dolor sit.", "ANNA", "Amet."];
    const last = ["Elit.", "Magna.", "Tempor."];
    expect(withoutHeaders(last.map((line, i) => ["Blue draft", ...body, line, `${i + 1}.`]))).toEqual(last.map((line) => [...body, line]));
  });
});
