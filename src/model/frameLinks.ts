/*
 * What happens to storyboard frames when their shots move or go away. Apart
 * from frames.ts, so the edits that move and delete shots can use it.
 */
import type { Frame, Project, Scene, Shot } from "./types";

/** A scene with these frames. With none it has no list at all. */
export function withFrames(scene: Scene, frames: Frame[]): Scene {
  if (frames.length > 0) return { ...scene, frames };
  const { frames: _none, ...rest } = scene;
  return rest;
}

/** The project with these frames in no scene. */
export function withLooseFrames(project: Project, looseFrames: Frame[]): Project {
  if (looseFrames.length > 0) return { ...project, looseFrames };
  const { looseFrames: _none, ...rest } = project;
  return rest;
}

export function mapFrames(project: Project, change: (frame: Frame) => Frame): Project {
  return withLooseFrames({ ...project, scenes: project.scenes.map((scene) => (scene.frames ? { ...scene, frames: scene.frames.map(change) } : scene)) }, (project.looseFrames ?? []).map(change));
}

/** What a shot says happens: its notes, else who or what is in it. */
export const shotCaptionText = (shot: Shot | undefined): string => shot?.notes?.trim() || [shot?.subject, shot?.additionalInfo].filter(Boolean).join(", ");

/** A scene with a frame put where frames run in shot order: after those of shots up to its own, else before the later ones. */
export function withFrameInOrder(scene: Scene, frame: Frame): Scene {
  const order = new Map(scene.shots.map((shot, i) => [shot.id, i]));
  const mine = order.get(frame.shotId ?? "") ?? Infinity;
  const frames = [...(scene.frames ?? [])];
  let after = -1;
  let before = -1;
  frames.forEach((one, i) => {
    const place = order.get(one.shotId ?? "");
    if (place === undefined) return;
    if (place <= mine) after = i;
    else if (before < 0) before = i;
  });
  frames.splice(after >= 0 ? after + 1 : before >= 0 ? before : frames.length, 0, frame);
  return { ...scene, frames };
}

/** Frames go along when their shot goes to another scene, and take their place there in shot order. */
export function framesFollowShots(project: Project): Project {
  if (!project.scenes.some((scene) => scene.frames)) return project;
  const home = new Map(project.scenes.flatMap((scene) => scene.shots.map((shot) => [shot.id, scene.id] as const)));
  const isAway = (scene: Scene, frame: Frame) => !!frame.shotId && home.has(frame.shotId) && home.get(frame.shotId) !== scene.id;
  const away = project.scenes.flatMap((scene) => (scene.frames ?? []).filter((frame) => isAway(scene, frame)));
  if (away.length === 0) return project;
  return {
    ...project,
    scenes: project.scenes.map((scene) => {
      const coming = away.filter((frame) => home.get(frame.shotId!) === scene.id);
      const kept = (scene.frames ?? []).filter((frame) => !isAway(scene, frame));
      if (coming.length === 0 && kept.length === (scene.frames ?? []).length) return scene;
      return coming.reduce(withFrameInOrder, withFrames(scene, kept));
    }),
  };
}

/** Frames of shots that are going away stay, unlinked, saying what they said. */
export function unlinkFrames(project: Project, shots: Shot[]): Project {
  const gone = new Map(shots.map((shot) => [shot.id, shot]));
  if (!project.scenes.some((scene) => scene.frames?.some((frame) => frame.shotId && gone.has(frame.shotId)))) return project;
  return mapFrames(project, (frame) => {
    const shot = frame.shotId ? gone.get(frame.shotId) : undefined;
    return shot ? unlinked(frame, shot) : frame;
  });
}

/** A frame without its shot, still saying what it said. */
export function unlinked({ shotId: _before, ...frame }: Frame, shot: Shot | undefined): Frame {
  const said = frame.caption ?? shotCaptionText(shot);
  return said ? { ...frame, caption: said } : frame;
}
