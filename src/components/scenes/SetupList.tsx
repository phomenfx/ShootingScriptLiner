/* The Scenes panel on the Setups tab: each scene with its setups. Picking one opens its plan. */
import { Copy, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, type MouseEvent } from "react";
import * as commands from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import { findSetup, shotsOf } from "../../model/setups";
import { listScenes } from "../../model/shotList";
import type { Setup } from "../../model/types";
import { openSetupId } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { openContextMenu } from "../ContextMenu";
import { setupLinks } from "../boardMenus";
import { NewSetupMenu } from "./NewSetupMenu";

const ICON = { size: 14, strokeWidth: 1.75 } as const;

export function SetupList() {
  const project = useProjectStore((s) => s.project);
  const planId = useSessionStore((s) => s.planId);
  const selection = useSessionStore((s) => s.selection);
  const listRef = useRef<HTMLDivElement>(null);
  const open = openSetupId(project, planId);
  const pick = (id: string) => useSessionStore.getState().select("setup", id);

  // Stepping through the setups keeps the open one in view.
  useEffect(() => {
    listRef.current?.querySelector(".setup-row.selected")?.scrollIntoView({ block: "nearest" });
  }, [open]);

  const menu = (e: MouseEvent, setup: Setup) => {
    pick(setup.id);
    openContextMenu(e, [
      { label: "New shot in this setup", onSelect: () => commands.newShotInSetup(setup.id) },
      { label: "Duplicate setup", shortcut: keysFor("duplicate"), onSelect: () => commands.copySetup(setup.id) },
      "separator",
      ...setupLinks(project, findSetup(project, setup.id)!.scene, setup.id),
      "separator",
      { label: "Delete setup", shortcut: "Del", danger: true, onSelect: () => void commands.removeSetup(setup.id) },
    ]);
  };

  return (
    <div className="scene-panel">
      <div className="scene-tools setup-tools">
        <NewSetupMenu className="tool-btn">
          <Plus size={13} strokeWidth={2} />
          Setup
        </NewSetupMenu>
      </div>
      <div className="scene-list" ref={listRef} role="grid" aria-label="Scenes and setups">
        {project.scenes.length === 0 && <p className="scene-list-empty">No scenes yet. Adding a setup makes the first one.</p>}
        {listScenes(project).map(({ scene, number, shots }) => (
          <div key={scene.id} className="scene-block">
            <div
              role="row"
              tabIndex={0}
              className={selection?.kind === "scene" && selection.ids[0] === scene.id ? "scene-row selected" : "scene-row"}
              onClick={() => useSessionStore.getState().select("scene", scene.id)}
              onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && useSessionStore.getState().select("scene", scene.id)}
            >
              <span className="scene-number">{number}</span>
              <span className="scene-heading setup-scene">{[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ") || "Untitled scene"}</span>
              <button
                type="button"
                className="row-btn"
                title={`Add a setup to scene ${number}`}
                aria-label={`Add a setup to scene ${number}`}
                onClick={(e) => {
                  e.stopPropagation();
                  const id = commands.newSetup(scene.id);
                  if (id) pick(id);
                }}
              >
                <Plus {...ICON} />
              </button>
            </div>
            <div className="scene-shots">
              {(scene.setups ?? []).map((setup) => {
                const inIt = new Set(shotsOf(scene, setup.id).map((shot) => shot.id));
                const names = shots.filter((item) => inIt.has(item.shot.id)).map((item) => item.id);
                return (
                  <div
                    key={setup.id}
                    role="row"
                    tabIndex={0}
                    aria-selected={open === setup.id}
                    className={open === setup.id ? "shot-row setup-row selected" : "shot-row setup-row"}
                    onClick={() => pick(setup.id)}
                    onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && pick(setup.id)}
                    onContextMenu={(e) => menu(e, setup)}
                  >
                    <span className="setup-name">{setup.name}</span>
                    <span className="setup-about">{setup.description}</span>
                    <span className="setup-shots" title={names.length > 0 ? `Shots ${names.join(", ")}` : undefined}>
                      {names.length > 0 ? names.join(" ") : "No shots"}
                    </span>
                    <button type="button" className="row-btn on-hover" title="Duplicate setup" aria-label={`Duplicate setup ${setup.name}`} onClick={(e) => (e.stopPropagation(), commands.copySetup(setup.id))}>
                      <Copy {...ICON} />
                    </button>
                    <button type="button" className="row-btn on-hover danger" title="Delete setup" aria-label={`Delete setup ${setup.name}`} onClick={(e) => (e.stopPropagation(), void commands.removeSetup(setup.id))}>
                      <Trash2 {...ICON} />
                    </button>
                  </div>
                );
              })}
              {!scene.setups?.length && <p className="scene-empty">No setups yet</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
