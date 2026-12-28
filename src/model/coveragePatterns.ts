/*
 * Coverage patterns: the usual shots of a scene, such as a master and singles,
 * added in one go. Each shot of a pattern is of everyone in the scene, of each
 * person in turn, or of no one (an insert).
 */
import { newId } from "../lib/ids";
import { isTransition } from "./coverage";
import { createShot } from "./defaults";
import { updateScene, type Edit } from "./edits";
import type { PageText, TextLine } from "./findText";
import { isPageHeader } from "./scriptCompare";
import { parseSceneHeading, scenesOfHeadings, usableHeadings, type FoundHeading } from "./sceneDetect";
import type { Mark, Project, Scene, Shot } from "./types";

export type PatternWho = "all" | "each" | "none";
export type PatternShot = { type: string; who: PatternWho };
export type CoveragePattern = { name: string; shots: PatternShot[] };

export const PATTERN_WHO: { id: PatternWho; label: string }[] = [
  { id: "all", label: "Everyone" },
  { id: "each", label: "Each person" },
  { id: "none", label: "No one" },
];

const all = (type: string): PatternShot => ({ type, who: "all" });
const each = (type: string): PatternShot => ({ type, who: "each" });
const none = (type: string): PatternShot => ({ type, who: "none" });

export const BUILT_IN_PATTERNS: CoveragePattern[] = [
  { name: "Master and singles", shots: [all("WS"), each("MCU")] },
  { name: "Master, singles and insert", shots: [all("WS"), each("MCU"), none("Insert")] },
  { name: "Master, two shot and close-ups", shots: [all("WS"), all("Two Shot"), each("CU")] },
  { name: "Over the shoulders", shots: [all("WS"), each("OTS"), each("CU")] },
  { name: "One person", shots: [all("WS"), all("MS"), all("CU"), none("Insert")] },
];

/* ---------- as text, for the settings file ---------- */

/** "Master and singles: WS (everyone), MCU (each person)" */
export const patternText = ({ name, shots }: CoveragePattern): string =>
  `${name}: ${shots.map(({ type, who }) => `${type} (${PATTERN_WHO.find((w) => w.id === who)!.label.toLowerCase()})`).join(", ")}`;

export function readPattern(text: string): CoveragePattern | undefined {
  const colon = text.indexOf(":");
  const name = text.slice(0, colon).trim();
  if (colon < 0 || !name) return undefined;
  const shots = text.slice(colon + 1).split(",").flatMap((part): PatternShot[] => {
    const [, type, who] = /^\s*(.*?)\s*(?:\(([^)]*)\))?\s*$/.exec(part)!;
    return type ? [{ type, who: PATTERN_WHO.find((w) => w.label.toLowerCase() === who?.trim().toLowerCase())?.id ?? "none" }] : [];
  });
  return shots.length > 0 ? { name, shots } : undefined;
}

/** Saved patterns, or undefined when they can't be read. */
export function cleanPatterns(raw: unknown): CoveragePattern[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw.flatMap((one): CoveragePattern[] => {
    const { name, shots } = (one ?? {}) as Partial<CoveragePattern>;
    if (typeof name !== "string" || !Array.isArray(shots)) return [];
    return [{ name, shots: shots.flatMap((s) => (s && typeof s.type === "string" ? [{ type: s.type, who: PATTERN_WHO.some((w) => w.id === s.who) ? s.who : "none" }] : [])) }];
  });
}

/* ---------- using one ---------- */

export type PlannedShot = { type: string; people: string[] };

/** The shots a pattern makes with these people. Without any it still makes one of each. */
export const plannedShots = (pattern: CoveragePattern, people: string[]): PlannedShot[] =>
  pattern.shots.flatMap(({ type, who }) =>
    who === "each" && people.length > 0 ? people.map((person) => ({ type, people: [person] })) : [{ type, people: who === "all" ? people : [] }]
  );

/** Adds the shots at the end of a scene. */
export const addCoverage =
  (sceneId: string, planned: PlannedShot[]): Edit =>
  (project) =>
    updateScene(sceneId, (scene) => ({
      ...scene,
      shots: [
        ...scene.shots,
        ...planned.map(({ type, people }): Shot => ({ ...createShot(project), id: newId(), ...(type ? { type } : {}), ...(people.length > 0 ? { subject: people.join(", "), cast: people } : {}) })),
      ],
    }))(project);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const unique = (names: string[]) => names.filter((name, i) => name.trim() && names.findIndex((other) => same(other, name)) === i);

/** A pattern of the shots a scene has now. Undefined when none of them has a type. */
export function patternOf(scene: Scene, name: string): CoveragePattern | undefined {
  const known = unique(scene.shots.flatMap((shot) => shot.cast ?? []));
  const shots: PatternShot[] = [];
  for (const shot of scene.shots) {
    if (!shot.type || shot.status === "cut") continue;
    const named = shot.cast?.length ? shot.cast : (shot.subject ?? "").split(/,|&|\band\b/i).map((s) => s.trim()).filter((s) => known.some((k) => same(k, s)));
    const who: PatternWho = named.length > 1 ? "all" : named.length === 1 ? "each" : "none";
    if (!shots.some((s) => s.type === shot.type && s.who === who)) shots.push({ type: shot.type, who });
  }
  return shots.length > 0 ? { name, shots } : undefined;
}

/* ---------- who is in a scene ---------- */

const EXTENSION = /\s*\([^)]*\)\s*$/;

/** "LOREM (CONT'D)" as a name, or nothing when it isn't one. */
function cueName(text: string): string | undefined {
  const name = text.replace(EXTENSION, "").replace(EXTENSION, "").trim();
  if (!/\p{Lu}/u.test(name) || name !== name.toUpperCase() || name.split(/\s+/).length > 4 || /[!?:,]$|\s[-–—]\s/.test(name)) return undefined;
  return name.toLowerCase().replace(/(^|[\s.\-'’/])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase()).replace(/(['’])S\b/g, "$1s");
}

/** Two people speaking at once have their names side by side, this far apart across the page. */
const SIDE_BY_SIDE = 0.05;

function cues(line: TextLine): string[] {
  const parts: string[] = [];
  let from = 0;
  line.spans.forEach((span, i) => {
    const before = line.spans[i - 1];
    if (!before || span.x0 - before.x1 < SIDE_BY_SIDE) return;
    parts.push(line.text.slice(from, span.from));
    from = span.from;
  });
  return [...parts, line.text.slice(from)].flatMap((part) => part.trim().split(/\s{3,}/)).flatMap((part) => cueName(part) ?? []);
}

/** Lines of text this close, in line heights, belong together. A name sits right over what is said. */
const RIGHT_UNDER = 0.7;

/** Who speaks in each scene, by the names over the dialogue. */
export function speakersByScene(project: Project, pages: PageText[]): Map<string, string[]> {
  const header = isPageHeader(pages.map((page) => page.lines.map((line) => line.text)));
  const scenes: { head: FoundHeading; names: string[] }[] = [];
  pages.forEach((page, p) => {
    const lines = page.lines.filter((line, i) => line.text.trim() && !header(p, i));
    lines.forEach((line, i) => {
      const text = line.text.trim();
      const head = parseSceneHeading(text);
      if (head) return void scenes.push({ head: { ...head, page: p + 1 }, names: [] });
      const next = lines[i + 1];
      if (!next || next.top - line.bottom > (line.bottom - line.top) * RIGHT_UNDER || isTransition(text)) return;
      const said = next.text.trim();
      if (/^\(|[.!?…-]$/.test(said) || said !== said.toUpperCase()) scenes[scenes.length - 1]?.names.push(...cues(line));
    });
  });
  const usable = new Set(usableHeadings(scenes.map((s) => s.head)));
  const used = scenes.filter((s) => usable.has(s.head));
  const out = new Map<string, string[]>();
  scenesOfHeadings(project, used.map((s) => s.head)).forEach((at, i) => {
    const id = at === undefined ? undefined : project.scenes[at]?.id;
    if (id) out.set(id, unique([...(out.get(id) ?? []), ...used[i]!.names]));
  });
  return out;
}

const actorNames = (marks: Mark[] | undefined) => (marks ?? []).flatMap((mark) => (mark.kind === "shape" && mark.shape === "actor" && mark.plan?.label ? [mark.plan.label] : []));

/** Everyone in a scene: from its shots, the actors on its floor plans, then who speaks in the script. Names are written as in the cast list. */
export function peopleIn(scene: Scene, speakers: string[], cast: string[]): string[] {
  const names = unique([...scene.shots.flatMap((shot) => shot.cast ?? []), ...(scene.setups ?? []).flatMap((setup) => actorNames(setup.plan?.marks)), ...speakers]);
  return unique(names.map((name) => cast.find((one) => same(one, name)) ?? name));
}
