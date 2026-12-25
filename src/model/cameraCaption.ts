import { shotIdLabel } from "./shotList";
import { cameraLabel, setupOf, type FoundSetup } from "./setups";
import type { Project, ShapeMark, Shot } from "./types";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The shots a camera on a plan films: those of its setup, less any put on another of the setup's cameras. */
export function shotsOnCamera({ scene, setup }: FoundSetup, camera: ShapeMark): Shot[] {
  const rows = setup.defaults.cameras ?? [];
  const row = rows.findIndex((one, i) => same(cameraLabel(one, i), camera.plan?.label ?? ""));
  return scene.shots.filter((shot) => setupOf(scene, shot) === setup && (shot.setupCamera === undefined || row < 0 || shot.setupCamera === row));
}

/** What is written under a camera: its setup and shots, looked up each time. */
export function cameraCaption(project: Project, found: FoundSetup, camera: ShapeMark): string {
  const shots = shotsOnCamera(found, camera).map((shot) => shotIdLabel(project, found.sceneIndex, found.scene.shots.indexOf(shot)));
  return [found.setup.name, shots.join(", ")].filter(Boolean).join(" · ");
}
