/* The Scenes panel on the Setups tab: each scene with its setups. Picking one opens its plan. */
import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import * as commands from "../../commands";
import { keysFor } from "../../hooks/useShortcutKeys";
import { findSetup, setupOf } from "../../model/setups";
import { listSetups } from "../../model/shotList";
import type { Scene, Setup } from "../../model/types";
import { openSetupId } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { openContextMenu } from "../ContextMenu";
import { setupLinks } from "../boardMenus";
import { ListTools } from "./ListTools";
import { NewSetupMenu } from "./NewSetupMenu";

const ICON = { size: 14, strokeWidth: 1.75 } as const;

export function SetupList() {
  const project = useProjectStore((s) => s.project);
  const planId = useSessionStore((s) => s.planId);
  const selection = useSessionStore((s) => s.selection);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const listed = useMemo(() => listSetups(project, search), [project, search]);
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

  /** Shots without a setup go in a new one, or in one the scene has. */
  const place = (e: MouseEvent, scene: Scene, shotIds: string[]) => {
    const add = () => {
      const id = commands.newSetup(scene.id, shotIds);
      if (id) pick(id);
    };
    if (!scene.setups?.length) return add();
    openContextMenu(e, [
      { label: shotIds.length === 1 ? "New setup with this shot" : "New setup with these shots", onSelect: add },
      "separator",
      ...scene.setups.map((setup) => ({ label: `Add to ${setup.name}`, onSelect: () => (commands.setShotSetup(shotIds, setup.id), pick(setup.id)) })),
    ]);
  };

  return (
    <div className="scene-panel">
      <div className="scene-tools">
        <ListTools what="setups" search={search} onSearch={setSearch} />
        <NewSetupMenu className="tool-btn">
          <Plus size={13} strokeWidth={2} />
          Setup
        </NewSetupMenu>
      </div>
      <div className="scene-list" ref={listRef} role="grid" aria-label="Scenes and setups">
        {project.scenes.length === 0 && <p className="scene-list-empty">No scenes yet. Adding a setup makes the first one.</p>}
        {searching && project.scenes.length > 0 && listed.length === 0 && <p className="scene-list-empty">Nothing matches "{search.trim()}".</p>}
        {listed.map(({ scene, number, setups }) => {
          // While searching, every match is shown.
          const folded = !searching && !!collapsed[scene.id];
          const total = scene.setups?.length ?? 0;
          const loose = searching ? [] : scene.shots.filter((shot) => !setupOf(scene, shot)).map((shot) => shot.id);
          return (
            <div key={scene.id} className="scene-block">
              <div
                role="row"
                tabIndex={0}
                className={selection?.kind === "scene" && selection.ids[0] === scene.id ? "scene-row selected" : "scene-row"}
                onClick={() => useSessionStore.getState().select("scene", scene.id)}
                onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && useSessionStore.getState().select("scene", scene.id)}
              >
                <button
                  type="button"
                  className="row-btn"
                  title={folded ? `Expand scene ${number}` : `Collapse scene ${number}`}
                  aria-label={folded ? `Expand scene ${number}` : `Collapse scene ${number}`}
                  onClick={(e) => (e.stopPropagation(), useSessionStore.getState().setSceneCollapsed(scene.id, !folded))}
                >
                  {folded ? <ChevronRight {...ICON} /> : <ChevronDown {...ICON} />}
                </button>
                <span className="scene-number">{number}</span>
                <span className="scene-heading setup-scene">{[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ") || "Untitled scene"}</span>
                {scene.heading.time && <span className="setup-time">{scene.heading.time}</span>}
                {folded && total > 0 && <span className="scene-count">{total}</span>}
                <button
                  type="button"
                  className="row-btn"
                  title={`Add a setup to scene ${number}`}
                  aria-label={`Add a setup to scene ${number}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const id = commands.newSetup(scene.id);
                    if (!id) return;
                    useSessionStore.getState().setSceneCollapsed(scene.id, false);
                    pick(id);
                  }}
                >
                  <Plus {...ICON} />
                </button>
              </div>
              {!folded && (
                <div className="scene-shots">
                  {setups.map(({ setup, shotIds: names }) => {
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
                  {loose.length > 0 ? (
                    <button type="button" className="setup-loose" title={total > 0 ? "Put them in a setup" : "Makes a setup with them"} onClick={(e) => place(e, scene, loose)}>
                      <Plus {...ICON} />
                      {loose.length === 1 ? "1 shot without a setup" : `${loose.length} shots without a setup`}
                    </button>
                  ) : (
                    total === 0 && !searching && <p className="scene-empty">No shots yet</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
