/*
 * Scene headings found in the script's own text (no OCR). A heading starts
 * with INT., EXT., INT./EXT., EXT./INT., I/E or EST., optionally after a
 * scene number ("2." or "2"), and may end with the number again.
 */
import { createScene } from "./defaults";
import { insertSceneAt, numberBetween, sceneNumber as sceneNumberOf, sceneNumbers as sceneNumbersOf } from "./numbering";
import type { TextLine } from "./findText";
import type { Project, Scene, SceneHeading } from "./types";

export type FoundHeading = {
  /** Printed scene number's whole part, when the script numbers its scenes. */
  number?: number;
  /** The printed scene number as written (12, 12A). */
  label?: string;
  heading: SceneHeading;
  page: number;
  /** How far down the page it is, from 0 to 1, when that was read. */
  top?: number;
};

const INDICATOR = /^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\s*\/\s*E\.?|INT\.|EXT\.|EST\.|INT|EXT|EST)(?=\s)/i;
const NUMBER = /^((\d+)[A-Z]?)\.?(?=\s)/i;
const TRAILING_NUMBER = /\s+\d+[A-Z]?\.?$/i;
/** Separators between location and time: " - ", " – ", " — ". */
const TIME_SPLIT = /\s+[-–—]+\s+/;

/** Tidies an indicator: "int" → "INT.", "int/ext" → "INT./EXT.", "i/e" → "I/E". */
function tidyIndicator(raw: string): string {
  const up = raw.toUpperCase().replace(/\s+/g, "");
  if (up.startsWith("I/E")) return "I/E";
  if (up.includes("/")) {
    const [a, b] = up.split("/");
    return `${a!.replace(/\.$/, "")}./${b!.replace(/\.$/, "")}.`;
  }
  return `${up.replace(/\.$/, "")}.`;
}

/** One line of script text as a heading, or null. */
export function parseSceneHeading(line: string): Omit<FoundHeading, "page" | "top"> | null {
  let text = line.replace(/\s+/g, " ").trim();
  let number: number | undefined;
  let label: string | undefined;
  const numbered = NUMBER.exec(text);
  if (numbered) {
    number = Number(numbered[2]);
    label = numbered[1]!.toUpperCase();
    text = text.slice(numbered[0].length).trim();
  }
  const indicator = INDICATOR.exec(text);
  if (!indicator) return null;
  let rest = text.slice(indicator[0].length).trim();
  // A number printed again at the end of the line (right margin).
  rest = rest.replace(TRAILING_NUMBER, "").trim();
  if (!rest) return null;
  // Headings are written in capitals; mixed-case lines are action that happens to start with "Int".
  if (rest !== rest.toUpperCase()) return null;
  const parts = rest.split(TIME_SPLIT);
  const time = parts.length > 1 ? parts.pop()!.trim() : "";
  const location = parts.join(" - ").trim();
  return { ...(number !== undefined ? { number, label } : {}), heading: { indicator: tidyIndicator(indicator[1]!), location, time } };
}

/** Headings in reading order from the lines of each page. */
export function findHeadings(pages: (string | TextLine)[][]): FoundHeading[] {
  const found: FoundHeading[] = [];
  pages.forEach((lines, index) => {
    for (const line of lines) {
      const [text, top] = typeof line === "string" ? [line] : [line.text, line.top];
      const hit = parseSceneHeading(text);
      if (hit) found.push({ ...hit, page: index + 1, ...(top !== undefined && { top }) });
    }
  });
  return found;
}

export const headingKey = (h: SceneHeading) => [h.indicator, h.location, h.time].map((s) => s.trim().toUpperCase().replace(/\s+/g, " ")).join("|");

/**
 * The script page a scene starts on: the heading with the same text (the nth
 * scene with that text takes the nth such heading), else the heading with its
 * scene number, else the heading in its position when the counts agree.
 */
export function scenePage(project: Project, index: number, found: FoundHeading[]): number | undefined {
  const scene = project.scenes[index];
  if (!scene) return undefined;
  const key = headingKey(scene.heading);
  if (key !== "||") {
    const nth = project.scenes.slice(0, index).filter((s) => headingKey(s.heading) === key).length;
    const hits = found.filter((h) => headingKey(h.heading) === key);
    const hit = hits[nth] ?? hits[0];
    if (hit) return hit.page;
  }
  const used = usableHeadings(found);
  const whole = Number(/^\d+/.exec(sceneNumberOf(project, index))?.[0] ?? NaN);
  const numbered = used.find((h) => h.number === whole);
  if (numbered) return numbered.page;
  if (used.length === project.scenes.length) return used[index]?.page;
  return undefined;
}

/** A line is often started a little over its scene's heading: this much of the page still counts. */
const OVER_HEADING = 0.02;

/** The scene a place on the script is in, `y` from 0 to 1. Undefined when the script has no headings, or the scene isn't in the list. */
export function sceneAt(project: Project, found: FoundHeading[], page: number, y: number): Scene | undefined {
  const used = usableHeadings(found);
  const above = used.filter((h) => h.page < page || (h.page === page && (h.top ?? 0) - OVER_HEADING <= y)).length;
  const index = scenesOfHeadings(project, used)[Math.max(0, above - 1)];
  return index === undefined ? undefined : project.scenes[index];
}

const isBlank = (scene: Scene) => !scene.heading.indicator.trim() && !scene.heading.location.trim() && !scene.heading.time.trim();

export type ScenePlan = {
  project: Project;
  /** Scenes given a heading. */
  filled: number;
  /** Of those, scenes that weren't in the list yet. */
  added: number;
  /** Blank scenes made to keep the numbering (a "2." with no scene 1). */
  blanks: number;
  /** Headings left alone because that scene already has one. */
  kept: number;
  /** The headings used: when most are numbered, unnumbered ones (a title page, say) are skipped. */
  used: FoundHeading[];
};

/** Headings of one draft matched with the scenes in the list: the scene's place, or undefined for one that isn't there. */
export function scenesOfHeadings(project: Project, heads: Pick<FoundHeading, "label" | "heading">[]): (number | undefined)[] {
  const byNumber = new Map(sceneNumbersOf(project).map((n, i) => [n.toUpperCase(), i]));
  const out = heads.map((head) => (head.label ? byNumber.get(head.label) : undefined));
  // Headings without a number go by their words and their order, so one put in between shifts none of the others.
  const free = heads.flatMap((head, i) => (head.label ? [] : [i]));
  const taken = new Set(out);
  const open = project.scenes.flatMap((_, i) => (taken.has(i) ? [] : [i]));
  const score = free.map((h) => open.map((s) => likeness(project.scenes[s]!, heads[h]!.heading)));
  const best = Array.from({ length: free.length + 1 }, () => new Array<number>(open.length + 1).fill(0));
  for (let h = free.length - 1; h >= 0; h -= 1) {
    for (let s = open.length - 1; s >= 0; s -= 1) best[h]![s] = Math.max(score[h]![s]! + best[h + 1]![s + 1]!, best[h + 1]![s]!, best[h]![s + 1]!);
  }
  for (let h = 0, s = 0; h < free.length && s < open.length; ) {
    if (best[h]![s] === score[h]![s]! + best[h + 1]![s + 1]!) out[free[h++]!] = open[s++];
    else if (best[h]![s] === best[h]![s + 1]) s += 1;
    else h += 1;
  }
  return out;
}

/** How well a scene goes with a heading in the same place: the same words best, then a blank scene, then one with its own heading. */
function likeness(scene: Scene, heading: SceneHeading): number {
  if (headingKey(scene.heading) === headingKey(heading)) return 3;
  if (isBlank(scene)) return 1;
  const words = (h: SceneHeading) => new Set(`${h.location} ${h.time}`.toUpperCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const [a, b] = [words(scene.heading), words(heading)];
  return 0.2 + (1.6 * [...a].filter((word) => b.has(word)).length) / Math.max(1, a.size + b.size);
}

/**
 * Puts a scene from the script in the list. With no number of its own it counts
 * on, unless that would change the numbers of scenes that already have shots.
 */
export function addScriptScene(project: Project, head: Pick<FoundHeading, "label" | "heading">, at: number): Project {
  const scene = createScene({ ...head.heading });
  const taken = head.label !== undefined && sceneNumbersOf(project).some((n) => n.toUpperCase() === head.label);
  if (head.label && !taken) return insertSceneAt(project, scene, head.label, at);
  if (head.label || project.scenes.slice(at).some((one) => one.shots.length > 0 || one.setups?.length)) return insertSceneAt(project, scene, numberBetween(project, at), at);
  return { ...project, scenes: [...project.scenes.slice(0, at), scene, ...project.scenes.slice(at)] };
}

export function usableHeadings(found: FoundHeading[]): FoundHeading[] {
  const numbered = found.filter((h) => h.number !== undefined);
  return numbered.length > 0 && numbered.length * 2 >= found.length ? numbered : found;
}

/**
 * Puts found headings into the scene list. Numbered headings go to that scene
 * number, making blank scenes for any gap; unnumbered ones follow in order,
 * with new ones put in after the scene before them. A scene that already has a
 * heading keeps it. With `useScriptNumbers`, each numbered heading becomes the
 * scene with that number as printed (12, 12A), typed onto the scene, with no
 * blank scenes for gaps.
 */
export function planScenes(project: Project, found: FoundHeading[], useScriptNumbers = false): ScenePlan {
  if (useScriptNumbers || !usableHeadings(found).some((hit) => hit.number !== undefined)) return planInOrder(project, usableHeadings(found));
  const scenes = [...project.scenes];
  let filled = 0;
  let blanks = 0;
  let kept = 0;
  let next = 0;
  const used = usableHeadings(found);
  for (const hit of used) {
    // Numbered: that position. Unnumbered: right after the last one placed.
    const index = hit.number !== undefined && hit.number > 0 ? hit.number - 1 : next;
    while (scenes.length <= index) {
      scenes.push(createScene());
      if (scenes.length - 1 < index) blanks += 1;
    }
    const scene = scenes[index]!;
    if (isBlank(scene)) {
      scenes[index] = { ...scene, heading: { ...hit.heading } };
      filled += 1;
    } else kept += 1;
    next = index + 1;
  }
  return { project: { ...project, scenes }, filled, added: scenes.length - project.scenes.length - blanks, blanks, kept, used };
}

/** Each heading to its own scene; those that have none go in where the script has them. */
function planInOrder(project: Project, used: FoundHeading[]): ScenePlan {
  const places = scenesOfHeadings(project, used).map((i) => (i === undefined ? undefined : project.scenes[i]!.id));
  let next = project;
  let [filled, added, kept, at] = [0, 0, 0, 0];
  used.forEach((hit, i) => {
    const id = places[i];
    if (id === undefined) {
      next = addScriptScene(next, hit, at);
      added += 1;
      filled += 1;
    } else {
      at = next.scenes.findIndex((scene) => scene.id === id);
      if (isBlank(next.scenes[at]!)) {
        next = { ...next, scenes: next.scenes.map((scene) => (scene.id === id ? { ...scene, heading: { ...hit.heading } } : scene)) };
        filled += 1;
      } else kept += 1;
    }
    at += 1;
  });
  return { project: next, filled, added, blanks: 0, kept, used };
}
