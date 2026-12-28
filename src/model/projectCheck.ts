/*
 * Project check: what is still open, in groups. Setups, times, dates and
 * frames only count once the project uses them, so a plain lined script isn't
 * told off for having no storyboard. Cut shots never count.
 */
import { effectiveShot } from "./captions";
import { findShot } from "./edits";
import { frameLabels } from "./frames";
import { fieldOn } from "./shotFields";
import { lineCountsByShot, listScenes } from "./shotList";
import { setupMinutes, setupOf } from "./setups";
import type { Project, Scene, Shot } from "./types";

/** Somewhere to go: something in the project, or a page of the script. */
export type Place = { kind: "scene" | "shot" | "setup" | "frame" | "mark" | "board"; id: string } | { kind: "page"; page: number };

export type CheckItem = { label: string; detail?: string; to: Place };
export type CheckGroup = { id: string; label: string; items: CheckItem[] };

export const sceneTitle = (number: string, { heading: { indicator, location, time } }: Scene): string => [`Scene ${number}`, [[indicator, location].filter(Boolean).join(" "), time].filter(Boolean).join(" - ")].filter(Boolean).join("  ");

export function checkProject(project: Project): CheckGroup[] {
  const scenes = listScenes(project);
  const shots = scenes.flatMap(({ scene, shots }) => shots.filter(({ shot }) => shot.status !== "cut").map(({ shot, id }) => ({ scene, shot, id })));
  const shotsWhere = (open: (shot: Shot, scene: Scene) => boolean): CheckItem[] =>
    shots.filter(({ shot, scene }) => open(shot, scene)).map(({ shot, id }) => ({ label: id, detail: [shot.type, shot.subject].filter(Boolean).join(" "), to: { kind: "shot", id: shot.id } }));

  const lines = lineCountsByShot(project);
  const setups = scenes.flatMap(({ scene }) => (scene.setups ?? []).map((setup) => ({ scene, setup })));
  const frames = scenes.flatMap(({ scene }) => scene.frames ?? []);
  const names = frames.length > 0 ? frameLabels(project) : new Map<string, string>();
  const frameItem = (id: string): CheckItem => ({ label: `Frame ${names.get(id) ?? "not linked"}`, to: { kind: "frame", id } });

  const time = (scene: Scene, shot: Shot) => {
    const setup = setupOf(scene, shot);
    return shot.estimatedMinutes ?? setup?.minutes;
  };
  const timed = fieldOn(project, "estimatedMinutes") && (shots.some(({ scene, shot }) => time(scene, shot) !== undefined) || setups.some(({ scene, setup }) => setupMinutes(scene, setup) !== undefined));
  const date = (scene: Scene, shot: Shot) => effectiveShot(scene, shot).date;
  const dated = fieldOn(project, "date") && shots.some(({ scene, shot }) => !!date(scene, shot));
  const inSetups = fieldOn(project, "setup") && setups.length > 0;

  const groups: CheckGroup[] = [
    { id: "scenes", label: "Scenes with no shots", items: scenes.filter(({ scene }) => scene.shots.length === 0).map(({ scene, number }) => ({ label: sceneTitle(number, scene), to: { kind: "scene", id: scene.id } })) },
    { id: "lines", label: "Shots with no line on the script", items: project.script ? shotsWhere((shot) => !lines.get(shot.id)) : [] },
    {
      id: "unlinked",
      label: "Lines not linked to a shot",
      items: project.marks.flatMap((mark): CheckItem[] =>
        mark.kind === "line" && !findShot(project, mark.shotId) ? [{ label: `Line on page ${mark.page}`, detail: mark.caption.text, to: { kind: "mark", id: mark.id } }] : []
      ),
    },
    { id: "setups", label: "Shots with no setup", items: inSetups ? shotsWhere((shot, scene) => !setupOf(scene, shot)) : [] },
    { id: "emptySetups", label: "Setups with no shots", items: inSetups ? setups.filter(({ scene, setup }) => !scene.shots.some((shot) => shot.setupId === setup.id)).map(({ setup }) => ({ label: `Setup ${setup.name}`, detail: setup.description, to: { kind: "setup", id: setup.id } })) : [] },
    { id: "times", label: "Shots with no time", items: timed ? shotsWhere((shot, scene) => time(scene, shot) === undefined) : [] },
    { id: "dates", label: "Shots with no scheduled date", items: dated ? shotsWhere((shot, scene) => !date(scene, shot)) : [] },
    { id: "frames", label: "Empty storyboard frames", items: frames.filter((frame) => frame.marks.length === 0).map((frame) => frameItem(frame.id)) },
    { id: "looseFrames", label: "Frames not linked to a shot", items: frames.filter((frame) => !findShot(project, frame.shotId)).map((frame, i) => ({ ...frameItem(frame.id), label: `Frame not linked ${i + 1}`, detail: frame.caption })) },
  ];
  return groups.filter((group) => group.items.length > 0);
}
