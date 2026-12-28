/** Adding the usual shots of a scene, and keeping patterns of one's own. */
import { addCoverage, BUILT_IN_PATTERNS, patternOf, peopleIn, speakersByScene, type CoveragePattern, type PlannedShot } from "../model/coveragePatterns";
import { rememberingTags, suggestionsFor } from "../model/suggestions";
import { breakUndoGroup, useProjectStore } from "../stores/projectStore";
import { usePrefsStore } from "../stores/prefsStore";
import { scriptFileForExport } from "./exporting";
import { scriptLayout } from "./find";
import { project, session } from "./shared";

export const coveragePatterns = (): CoveragePattern[] => usePrefsStore.getState().coveragePatterns ?? BUILT_IN_PATTERNS;

export const openCoverage = (sceneId: string): void => session().setCoverageFor(sceneId);

/** The project's cast: the list in Settings, then anyone else in a shot. */
export const castList = (): string[] => {
  const p = project();
  return [...new Set([...suggestionsFor(p, "cast", usePrefsStore.getState().suggestionDefaults), ...p.scenes.flatMap((scene) => scene.shots.flatMap((shot) => shot.cast ?? []))])];
};

/** Who is in a scene, from its shots, plans and the script's text. */
export async function peopleOfScene(sceneId: string): Promise<string[]> {
  const scene = project().scenes.find((s) => s.id === sceneId);
  if (!scene) return [];
  let speakers: string[] = [];
  try {
    const file = await scriptFileForExport();
    if (file) speakers = speakersByScene(project(), await scriptLayout(file)).get(sceneId) ?? [];
  } catch {
    // Without readable text, the shots and plans say who is in it.
  }
  return peopleIn(scene, speakers, castList());
}

export function addPlannedShots(sceneId: string, planned: PlannedShot[]): void {
  const before = project().scenes.find((s) => s.id === sceneId)?.shots.length ?? 0;
  breakUndoGroup();
  useProjectStore.getState().apply(rememberingTags(addCoverage(sceneId, planned), usePrefsStore.getState().suggestionDefaults));
  breakUndoGroup();
  session().setSceneCollapsed(sceneId, false);
  const added = project().scenes.find((s) => s.id === sceneId)?.shots.slice(before) ?? [];
  if (added.length > 0) session().selectMany("shot", added.map((shot) => shot.id));
}

/** Keeps a scene's shots as a pattern. Returns its place in the list, or nothing when no shot has a type. */
export function keepPattern(sceneId: string, number: string): number | undefined {
  const scene = project().scenes.find((s) => s.id === sceneId);
  const now = coveragePatterns();
  let name = `Like scene ${number}`;
  for (let n = 2; now.some((one) => one.name === name); n += 1) name = `Like scene ${number} (${n})`;
  const pattern = scene && patternOf(scene, name);
  if (!pattern) return undefined;
  usePrefsStore.getState().setCoveragePatterns([...now, pattern]);
  return now.length;
}
