import { everyMark } from "../model/sheets";
import type { Project as V2Project } from "../model/types";

/** Fonts used by version 2 marks and the mark defaults. */
export function collectMarkFontFamilies(project: V2Project): string[] {
  const families = new Set<string>();
  families.add(project.settings.markDefaults.line.caption.font);
  families.add(project.settings.markDefaults.text.style.font);
  for (const mark of everyMark(project)) {
    if (mark.kind === "line") families.add(mark.caption.font);
    else if (mark.kind === "text") families.add(mark.style.font);
    else if (mark.kind === "shape" && mark.plan?.textStyle?.font) families.add(mark.plan.textStyle.font);
  }
  return [...families];
}
