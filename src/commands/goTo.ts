/** Going to something found by the project check or the search. */
import { openPassages, sceneText } from "../model/coverage";
import { findFrame } from "../model/frames";
import { findSetup } from "../model/setups";
import { findShot } from "../model/edits";
import type { TextLine } from "../model/findText";
import type { Place } from "../model/projectCheck";
import { scriptLayout, setFindQuery } from "./find";
import { showFrame, showSetup } from "./frames";
import { project, session } from "./shared";
import { jumpToScene, jumpToShot } from "./view";

function showPage(page: number): void {
  if (session().scenesView === "table") session().setScenesView("list"); // the table covers the page
  session().setTab("script");
  session().setViewerPage(page);
  session().setActivePage(page);
}

export function goTo(to: Place): void {
  const p = project();
  switch (to.kind) {
    case "page":
      return showPage(to.page);
    case "scene":
      session().setTab("script");
      return void jumpToScene(to.id);
    case "shot": {
      const found = findShot(p, to.id);
      if (!found) return;
      session().setSceneCollapsed(found.scene.id, false);
      if (jumpToShot(to.id)) return;
      session().setTab("script");
      return session().select("shot", to.id);
    }
    case "setup":
      if (session().scenesView === "table") session().setScenesView("list");
      return void (findSetup(p, to.id) && showSetup(to.id));
    case "frame":
      return void (findFrame(p, to.id) && showFrame(to.id));
    case "board":
      if (session().scenesView === "table") session().setScenesView("list");
      session().setTab("storyboards");
      session().setBoardView("pages");
      return session().setBoardId(to.id);
    case "mark": {
      const mark = p.marks.find((m) => m.id === to.id);
      if (!mark) return;
      showPage(mark.page);
      return session().select("mark", mark.id);
    }
  }
}

/** The script's text to check for lines, page by page. Empty for a scan. */
export const readCheckText = async (file: File): Promise<TextLine[][]> => sceneText(await scriptLayout(file));

/** Shows a page with its open passages tinted. */
export function showOpenPassages(page: number, text: TextLine[][]): void {
  session().setCoverage({ on: true, text });
  showPage(page);
}

/** How many passages of each page have no line, for the pages that have any. */
export const openPages = (text: TextLine[][]): { page: number; count: number }[] =>
  text.map((lines, i) => ({ page: i + 1, count: openPassages(project(), i + 1, lines).length })).filter(({ count }) => count > 0);

export const setProjectCheck = (on: boolean): void => session().setProjectCheckOpen(on);
export const openSearch = (): void => session().setSearchOpen(true);

/** Looks for the same words in the script's own text. */
export function findOnScript(query: string): void {
  if (session().scenesView === "table") session().setScenesView("list");
  session().setTab("script");
  session().setFind({ open: true });
  void setFindQuery(query);
}
