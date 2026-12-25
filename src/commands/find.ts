/** Find on script (Ctrl+F). */
import { findMatches, type PageText } from "../model/findText";
import { scriptFileForExport } from "./exporting";
import { errorText, notify, project, session } from "./shared";

const layoutCache = new WeakMap<File, Promise<PageText[]>>();

/** The script's text with where it sits. Read once for each file. */
export function scriptLayout(file: File): Promise<PageText[]> {
  let layout = layoutCache.get(file);
  if (!layout) {
    layout = import("../io/scriptText").then(({ readScriptLayout }) => readScriptLayout(file));
    layoutCache.set(file, layout);
  }
  return layout;
}

/** Opens the find bar (Ctrl+F). */
export function openFind(): void {
  if (!project().script) {
    notify("Import the script PDF first, then search it.");
    return;
  }
  session().setTab("script");
  session().setFind({ open: true });
  requestAnimationFrame(() => (document.querySelector(".find-bar input") as HTMLInputElement | null)?.select());
}

export function closeFind(): void {
  session().setFind({ open: false, matches: [], index: 0 });
}

/** Searches the script and shows the first match at or after the page in view. */
export async function setFindQuery(query: string): Promise<void> {
  session().setFind({ query });
  if (!query.trim()) return session().setFind({ matches: [], index: 0, busy: false });
  const file = await scriptFileForExport();
  if (!file) return;
  if (!layoutCache.has(file)) session().setFind({ busy: true });
  try {
    const pages = await scriptLayout(file);
    if (session().find.query !== query) return; // typed on since
    const matches = findMatches(pages, query);
    const fromPage = session().viewerPage;
    const first = Math.max(0, matches.findIndex((m) => m.page >= fromPage));
    session().setFind({ matches, index: first, busy: false });
    if (matches.length > 0) showFindMatch(first);
  } catch (error) {
    session().setFind({ busy: false });
    notify(errorText(error, "Could not read the script's text."));
  }
}

function showFindMatch(index: number): void {
  const match = session().find.matches[index];
  if (!match) return;
  session().setViewerPage(match.page);
  session().setActivePage(match.page);
}

/** The next match (or the previous one), wrapping around. */
export function findStep(by: 1 | -1): void {
  const { matches, index } = session().find;
  if (matches.length === 0) return;
  const next = (index + by + matches.length) % matches.length;
  session().setFind({ index: next });
  showFindMatch(next);
}
