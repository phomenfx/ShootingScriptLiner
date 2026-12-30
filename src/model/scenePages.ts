/*
 * How long each scene is on the script: from its heading to the next one, in
 * eighths of a page. Margins, and the blank rest of a page that ends early, make
 * no scene longer. A scene whose heading isn't found has only the
 * length its lines cover.
 */
import type { PageText } from "./findText";
import { sceneNumbers } from "./numbering";
import { formatEighths, linedPages, sceneLength } from "./pageLength";
import { findHeadings, headingKey, scenesOfHeadings, usableHeadings, type FoundHeading } from "./sceneDetect";
import { isPageHeader } from "./scriptCompare";
import type { Project, Scene } from "./types";

/** Where the scenes start on the script, and how much of each page has text. Both go from 0 to 1 between the margins. */
export type ScriptPlan = { heads: (FoundHeading & { y: number })[]; filled: number[] };

/** A page this full is a full one: a line or two is often left for the next page. */
const FULL = 7 / 8;

export function readScriptPlan(pages: PageText[]): ScriptPlan | null {
  const header = isPageHeader(pages.map((page) => page.lines.map((line) => line.text)));
  const text = pages.map((page, p) => page.lines.filter((line, i) => line.text.trim() && !header(p, i)));
  const lines = text.flat();
  const heads = usableHeadings(findHeadings(text)).filter((head) => head.top !== undefined);
  if (heads.length === 0) return null;
  const top = Math.min(...lines.map((line) => line.top));
  // A short script may have no full page: the margins are about the same then.
  const bottom = Math.max(1 - top, ...lines.map((line) => line.bottom));
  const at = (y: number) => Math.min(1, Math.max(0, (y - top) / (bottom - top)));
  const filled = text.map((page) => at(Math.max(0, ...page.map((line) => line.bottom))));
  return { heads: heads.map((head) => ({ ...head, y: at(head.top!) })), filled: filled.map((part) => (part >= FULL ? 1 : part)) };
}

export type ScenePages = ReadonlyMap<string, { eighths: number; pages: number[] }>;

export const NO_SCENE_PAGES: ScenePages = new Map();

let last: { plan: ScriptPlan; list: string; found: ScenePages } | null = null;

/** The length of each scene whose heading is on the script. The same answer comes back until the scene list or the script changes. */
export function scenePages(project: Project, plan: ScriptPlan | null): ScenePages {
  if (!plan) return NO_SCENE_PAGES;
  const numbers = sceneNumbers(project);
  const list = project.scenes.map((scene, i) => `${scene.id}|${numbers[i]}|${headingKey(scene.heading)}`).join("\n");
  if (last?.plan === plan && last.list === list) return last.found;
  const { heads, filled } = plan;
  const found = new Map<string, { eighths: number; pages: number[] }>();
  scenesOfHeadings(project, heads).forEach((index, i) => {
    if (index === undefined) return;
    const next = heads[i + 1];
    const from = heads[i]!;
    let covered = 0;
    const pages: number[] = [];
    for (let page = from.page; page <= (next?.page ?? filled.length); page += 1) {
      const part = (page === next?.page ? next.y : filled[page - 1]!) - (page === from.page ? from.y : 0);
      if (part <= 0) continue;
      covered += part;
      pages.push(page);
    }
    found.set(project.scenes[index]!.id, { eighths: Math.max(1, Math.round(covered * 8)), pages });
  });
  last = { plan, list, found };
  return found;
}

/**
 * "1 3/8 pgs", or "1 3/8 pgs lined" when only the lines say how long the scenes
 * are. "" when nothing does. Among scenes that are on the script, one that isn't
 * adds nothing: its lines are on pages the others have.
 */
export function pagesOfScenes(project: Project, scenes: Scene[], real: ScenePages): string {
  const known = scenes.flatMap((scene) => real.get(scene.id) ?? []);
  if (known.length > 0) return `${formatEighths(known.reduce((sum, { eighths }) => sum + eighths, 0))} pgs`;
  const lined = sceneLength(project, scenes.flatMap((scene) => scene.shots.map((shot) => shot.id)));
  return lined.lineCount > 0 ? linedPages(lined.eighths) : "";
}
