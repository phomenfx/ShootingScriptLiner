import * as commands from "../../commands";
import { findShot } from "../../model/edits";
import { cameraLabel, setupOf } from "../../model/setups";
import type { Project } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";
import type { ContextMenuItem } from "../ContextMenu";

/** Menu rows that put shots in a setup. Empty when the shots are of different scenes: a setup belongs to one. */
export function setupMenu(project: Project, shotIds: string[]): ContextMenuItem[] {
  const found = shotIds.flatMap((id) => findShot(project, id) ?? []);
  const scene = found[0]?.scene;
  if (!scene || found.some((f) => f.scene !== scene)) return [];
  const linked = new Set(found.map((f) => setupOf(scene, f.shot)?.id));
  const only = linked.size === 1 ? [...linked][0] : null;
  const setup = scene.setups?.find((s) => s.id === only);
  const cameras = (found.length === 1 && !found[0]!.shot.own?.cameras && setup?.defaults.cameras) || [];
  const picked = found[0]!.shot.setupCamera;
  return [
    { label: "No setup", checked: only === undefined, onSelect: () => commands.setShotSetup(shotIds, undefined) },
    ...(scene.setups ?? []).map((s) => ({
      label: [s.name, s.description].filter(Boolean).join("  ·  "),
      checked: s.id === only,
      onSelect: () => commands.setShotSetup(shotIds, s.id),
    })),
    { label: "New setup", checked: false, onSelect: () => void commands.newSetup(scene.id, shotIds) },
    ...(cameras.length > 1
      ? [
          "separator" as const,
          { heading: "Camera" },
          { label: "All cameras", checked: picked === undefined, onSelect: () => commands.setShotCamera(shotIds[0]!, undefined) },
          ...cameras.map((camera, i) => ({
            label: [cameraLabel(camera, i), camera.lenses.join(" + ")].filter(Boolean).join("  ·  "),
            checked: picked === i,
            onSelect: () => commands.setShotCamera(shotIds[0]!, i),
          })),
        ]
      : []),
    ...(setup ? ["separator" as const, { label: `Open setup ${setup.name}`, onSelect: () => useSessionStore.getState().select("setup", setup.id) }] : []),
  ];
}
