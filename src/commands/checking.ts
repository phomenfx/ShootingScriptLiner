/** Stepping through the marks to check after a script update. */
import type { MarkToCheck } from "../model/followText";
import { project, session } from "./shared";

/** Shows the list from its first mark. Marks that are gone since are left out. */
export function startChecking(items: MarkToCheck[], index = 0): void {
  const marks = new Set(project().marks.map((mark) => mark.id));
  const left = items.filter((item) => marks.has(item.id));
  const at = left.length ? ((index % left.length) + left.length) % left.length : 0;
  session().setToCheck({ items: left, index: at });
  const mark = project().marks.find((m) => m.id === left[at]?.id);
  if (!mark) return;
  session().setTab("script");
  session().setViewerPage(mark.page);
  session().setActivePage(mark.page);
  session().select("mark", mark.id);
}

export function stepCheck(by: 1 | -1): void {
  const { items, index } = session().toCheck;
  startChecking(items, index + by);
}

/** Takes the mark off the list and goes to the next. */
export function markChecked(): void {
  const { items, index } = session().toCheck;
  startChecking(items.filter((_, i) => i !== index), index === items.length - 1 ? 0 : index);
}

export const stopChecking = (): void => session().setToCheck({ items: [], index: 0 });
