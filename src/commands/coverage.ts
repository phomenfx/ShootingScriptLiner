/** The coverage check: script text that no line covers. */
import { hasSceneText, openPassages, sceneText } from "../model/coverage";
import { scriptLayout } from "./find";
import { scriptFileForExport } from "./exporting";
import { errorText, notify, project, session } from "./shared";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Reads what to check from the script. Without any text the check turns itself off and says why. */
export async function readCoverageText(file: File): Promise<boolean> {
  try {
    const pages = await scriptLayout(file);
    if (!session().coverage.on) return false;
    if (hasSceneText(pages)) {
      session().setCoverage({ text: sceneText(pages) });
      return true;
    }
    notify(
      pages.some((page) => page.lines.length > 0)
        ? "The coverage check looks for scene headings like INT. KITCHEN - DAY, and found none in this script's text."
        : "This script has no text to check: it is a scan. Recognize its text in a PDF app first, then choose File > Update script PDF."
    );
  } catch (error) {
    notify(errorText(error, "Could not read the script's text."));
  }
  session().setCoverage({ on: false, text: null });
  return false;
}

/** Turns the check on or off, and says how much is open. */
export async function setCoverageCheck(on: boolean): Promise<void> {
  if (!on) return session().setCoverage({ on: false, text: null });
  const file = await scriptFileForExport();
  if (!file) return notify("Import the script PDF first, then check its coverage.");
  session().setTab("script");
  session().setCoverage({ on: true, text: null });
  if (!(await readCoverageText(file))) return;
  const onPages = session().coverage.text!.map((lines, i) => openPassages(project(), i + 1, lines).length).filter(Boolean);
  const count = onPages.reduce((a, b) => a + b, 0);
  session().flashNotice(count === 0 ? "Every scene is covered by lines." : `${plural(count, "passage")} on ${plural(onPages.length, "page")} ${count === 1 ? "has" : "have"} no line yet.`);
}
