import { DATA_REVISION } from "../model/defaults";
import type { Project } from "../model/types";

/**
 * Serializes a project as version 2 JSON, or 3 when it has setups, rooms, storyboard frames or pages, or 4 when
 * it has shooting days or takes. The key order is fixed so that two saves of the same project differ only where the project does.
 * `compact` leaves out the line breaks that make it easy to read.
 */
export function serializeProject(project: Project, now: Date = new Date(), compact = false): string {
  const out: Omit<Project, "version"> & { version: 2 | 3 | 4 } = {
    version: project.days?.length || project.takes?.length || project.scenes.some((scene) => scene.shots.some((shot) => shot.onSet)) ? 4 : project.boards?.length || project.looseFrames?.length || project.rooms?.length || project.scenes.some((scene) => scene.setups?.length || scene.frames?.length) ? 3 : 2,
    dataRevision: DATA_REVISION,
    savedAt: now.toISOString(),
    appVersion: __APP_VERSION__,
    name: project.name,
    ...(project.script ? { script: project.script } : {}),
    settings: project.settings,
    scenes: project.scenes,
    ...(project.days?.length ? { days: project.days } : {}),
    ...(project.takes?.length ? { takes: project.takes } : {}),
    ...(project.rooms?.length ? { rooms: project.rooms } : {}),
    ...(project.looseFrames?.length ? { looseFrames: project.looseFrames } : {}),
    ...(project.boards?.length ? { boards: project.boards } : {}),
    marks: project.marks,
    assets: project.assets,
    ...(project.guides?.length ? { guides: project.guides } : {}),
    ...(project.unplacedV1Marks?.length ? { unplacedV1Marks: project.unplacedV1Marks } : {}),
    ...(project.view ? { view: project.view } : {}),
  };
  return compact ? JSON.stringify(out) : JSON.stringify(out, null, 2);
}

/** File-safe stem built from the project name. */
export function projectFileStem(project: Pick<Project, "name">): string {
  return project.name.replace(/[^\w.-]+/g, "_") || "project";
}
