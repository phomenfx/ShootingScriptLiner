/**
 * Read-only helpers shared by the Outliner and the shot-list table:
 * shot IDs, status and priority cycling, searching, and line counts.
 */
import { builtInEntries, choiceEntries, choiceLabel } from "./registry";
import { sceneNumber, shotNumber } from "./numbering";
import { setupOf } from "./setups";
import type { Project, Scene, Shot } from "./types";

/** A shot's number: typed, or counted on from the one before (1A, 1B… or 1.1, 1.2…). */
export const shotIdLabel = (project: Project, sceneIndex: number, shotIndex: number): string => shotNumber(project, sceneIndex, shotIndex);

/** A scene's heading: INT. KITCHEN - DAY. */
export function sceneHeading({ heading: { indicator, location, time } }: Scene): string {
  return [[indicator, location].filter(Boolean).join(" "), time].filter(Boolean).join(" - ") || "Untitled scene";
}

/** The next entry of a choice list after `key`, wrapping around. Unknown keys start over. */
function nextChoice(field: "status" | "priority", key: string, lists: Project["settings"]["lists"]): string {
  const keys = choiceEntries(field, lists).map((entry) => entry.key);
  return keys[(keys.indexOf(key) + 1) % keys.length] ?? builtInEntries(field)[0]!.key;
}

/** Planned → Shot → Pickup → Cut → Planned (then any custom entries). */
export const nextStatus = (key: string, lists: Project["settings"]["lists"]) =>
  nextChoice("status", key, lists);

/** Normal → Must have → Nice to have → Low priority → Normal. */
export const nextPriority = (key: string, lists: Project["settings"]["lists"]) =>
  nextChoice("priority", key, lists);

/** Whether a priority says nothing special. In projects from before there was Normal, that is what new shots start with. */
export const isUsualPriority = (project: Project, key: string): boolean => key === "normal" || (key === "nice" && project.settings.general.newShotPriority === "nice");

/** How many lines each shot has on the script. */
export function lineCountsByShot(project: Project): Map<string, number> {
  const counts = new Map<string, number>();
  for (const mark of project.marks) {
    if (mark.kind === "line" && mark.shotId) counts.set(mark.shotId, (counts.get(mark.shotId) ?? 0) + 1);
  }
  return counts;
}

/** Whether text has these words in it. They are lowercase. */
export function textMatches(text: string | undefined, needle: string): boolean {
  return !!text && text.toLowerCase().includes(needle);
}

/** Whether a scene's number or heading has these words in it. */
export const headingMatches = ({ heading: { indicator, location, time } }: Scene, number: string, needle: string): boolean => textMatches(`${number} ${indicator} ${location} ${time}`, needle);

function shotMatches(scene: Scene, shot: Shot, id: string, needle: string, project: Project): boolean {
  const lists = project.settings.lists;
  return (
    textMatches(id, needle) ||
    textMatches(shot.type, needle) ||
    textMatches(shot.subject, needle) ||
    textMatches(shot.additionalInfo, needle) ||
    textMatches(shot.angle, needle) ||
    textMatches(shot.notes, needle) ||
    textMatches(setupOf(scene, shot)?.name, needle) ||
    (shot.cast ?? []).some((name) => textMatches(name, needle)) ||
    (shot.tags ?? []).some((tag) => textMatches(choiceLabel("tags", tag, lists), needle)) ||
    textMatches(choiceLabel("status", shot.status, lists), needle)
  );
}

export type ListedShot = { shot: Shot; shotIndex: number; id: string };
export type ListedScene = { scene: Scene; sceneIndex: number; number: string; shots: ListedShot[] };

/**
 * Scenes and shots in order, each with its position and ID. With a search,
 * only matching shots are kept; a scene whose heading matches keeps all of its
 * shots, and scenes with nothing to show are dropped.
 */
export function listScenes(project: Project, search = ""): ListedScene[] {
  const needle = search.trim().toLowerCase();
  const result: ListedScene[] = [];
  project.scenes.forEach((scene, sceneIndex) => {
    const all = scene.shots.map((shot, shotIndex) => ({
      shot,
      shotIndex,
      id: shotIdLabel(project, sceneIndex, shotIndex),
    }));
    if (!needle) {
      result.push({ scene, sceneIndex, number: sceneNumber(project, sceneIndex), shots: all });
      return;
    }
    const headingHit = headingMatches(scene, sceneNumber(project, sceneIndex), needle);
    const shots = headingHit ? all : all.filter((item) => shotMatches(scene, item.shot, item.id, needle, project));
    if (headingHit || shots.length > 0) result.push({ scene, sceneIndex, number: sceneNumber(project, sceneIndex), shots });
  });
  return result;
}
