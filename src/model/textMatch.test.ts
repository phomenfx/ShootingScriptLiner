import { describe, expect, it } from "vitest";
import type { PageText } from "./findText";
import { matchText, readDraft } from "./textMatch";

const page = (...texts: string[]): PageText => ({ lines: texts.map((text, i) => ({ text, spans: [{ from: 0, to: text.length, x0: 0.2, x1: 0.6 }], top: 0.1 + i * 0.02, bottom: 0.115 + i * 0.02 })) });
/** For each line of the old draft: its first line in the new one, "?" when unsure, "-" when gone. */
const places = (old: PageText[], now: PageText[]) => matchText(readDraft(old), readDraft(now)).rows.map((row) => (row ? `${row.from}${row.sure ? "" : "?"}` : "-")).join(" ");

const KITCHEN = ["INT. KITCHEN - DAY", "Rain hammers the windows while a kettle screams.", "ANNA", "Nobody ever answers that telephone anymore."];
const HARBOR = ["EXT. HARBOR - NIGHT", "Two boats knock together in the dark water.", "BEN", "We should have left before the storm arrived."];

describe("matching the text of two drafts", () => {
  it("finds every line again when nothing changed", () => {
    expect(places([page(...KITCHEN, ...HARBOR)], [page(...KITCHEN, ...HARBOR)])).toBe("0 1 2 3 4 5 6 7");
  });

  it("follows text that wraps differently", () => {
    const wrapped = ["INT. KITCHEN - DAY", "Rain hammers the windows", "while a kettle screams.", "ANNA", "Nobody ever answers", "that telephone anymore."];
    expect(places([page(...KITCHEN)], [page(...wrapped)])).toBe("0 1 3 4");
  });

  it("follows scenes that changed places", () => {
    expect(places([page(...KITCHEN, ...HARBOR)], [page(...HARBOR, ...KITCHEN)])).toBe("4 5 6 7 0 1 2 3");
  });

  it("knows what is gone, and isn't sure of what was mostly rewritten", () => {
    const cut = [KITCHEN[0]!, KITCHEN[2]!, KITCHEN[3]!];
    expect(places([page(...KITCHEN)], [page(...cut)])).toBe("0 - 1 2");
    const rewritten = [KITCHEN[0]!, "Rain hammers the garden and somebody quietly closes every shutter.", KITCHEN[2]!, KITCHEN[3]!];
    expect(places([page(...KITCHEN)], [page(...rewritten)])).toBe("0 1? 2 3");
  });

  it("reads past the small mistakes of text recognition", () => {
    const scanned = ["lNT. KlTCHEN - DAY", "Rain harnmers the w1ndows whi1e a kett1e screarns.", "ANNA", "Nobady ever answers that te1ephone anymore."];
    expect(places([page(...KITCHEN)], [page(...scanned)])).toBe("0 1 2 3");
  });

  it("leaves out page numbers and names at the top of pages", () => {
    const old = [page("White draft 1.", ...KITCHEN), page("White draft 2.", ...HARBOR), page("White draft 3.", "Fin.")];
    const now = [page("Blue draft 1.", ...KITCHEN), page("Blue draft 2.", ...HARBOR), page("Blue draft 3.", "Fin.")];
    expect(places(old, now)).toBe("0 1 2 3 4 5 6 7 8");
  });
});
