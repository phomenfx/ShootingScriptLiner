/*
 * Scenes that are new in an updated script, put in the list where the script
 * has them. The drafts have been compared by then, so a scene whose heading was
 * rewritten isn't new, and one taken off the list on purpose isn't brought back.
 */
import { addScriptScene, headingKey, scenesOfHeadings, usableHeadings, type FoundHeading } from "./sceneDetect";
import { sceneNumber, sceneNumbers } from "./numbering";
import type { DraftScene, TextMatch } from "./textMatch";
import type { Project } from "./types";

/** The project with the new scenes in it, and the name of each: "6A INT. GARAGE - NIGHT". */
export function addNewScenes(project: Project, match: TextMatch): { project: Project; added: string[] } {
  const headed = (scenes: DraftScene[]) => {
    const usable = new Set(usableHeadings(scenes.flatMap((scene) => scene.found ?? [])));
    return scenes.filter((scene): scene is DraftScene & { found: FoundHeading } => !!scene.found && usable.has(scene.found));
  };
  const [was, now] = [headed(match.old.scenes), headed(match.now.scenes)];
  const before = new Map(match.scenes.map(([x, y]) => [y, x]));
  // Another script altogether: nothing to go by.
  if (!now.some((scene) => before.has(scene))) return { project, added: [] };

  const inList = scenesOfHeadings(project, was.map((scene) => scene.found));
  const idOf = new Map<DraftScene, string>(was.flatMap((scene, i) => (inList[i] === undefined ? [] : [[scene, project.scenes[inList[i]!]!.id] as const])));
  const taken = new Set(idOf.values());
  /** One added by hand already, by its number or its heading. */
  const byHand = ({ label, heading }: FoundHeading) => {
    const numbers = sceneNumbers(project);
    return project.scenes.find((scene, i) => !taken.has(scene.id) && (label ? numbers[i]!.toUpperCase() === label : headingKey(scene.heading) === headingKey(heading)))?.id;
  };

  let next = project;
  let at = 0;
  const ids: string[] = [];
  for (const scene of now) {
    const old = before.get(scene);
    const id = old ? idOf.get(old) : byHand(scene.found);
    if (id !== undefined) {
      taken.add(id);
      at = next.scenes.findIndex((one) => one.id === id) + 1;
    } else if (!old) {
      next = addScriptScene(next, scene.found, at);
      ids.push(next.scenes[at]!.id);
      at += 1;
    }
  }
  const nameOf = (id: string) => {
    const i = next.scenes.findIndex((scene) => scene.id === id);
    const { indicator, location, time } = next.scenes[i]!.heading;
    return `${sceneNumber(next, i)} ${indicator} ${location}${time ? ` - ${time}` : ""}`;
  };
  return { project: next, added: ids.map(nameOf) };
}
