/* A setup in the Outliner, and its shots under it while it is open. */
import { Copy, Trash2 } from "lucide-react";
import { type CSSProperties, type ReactNode } from "react";
import * as commands from "../../commands";
import { setupColor } from "../../model/colors";
import type { ListedSetup } from "../../model/outline";
import { setSetupInfo } from "../../model/setupTable";
import type { Project, Scene } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";
import { UnitFold } from "../schedule/UnitFold";
import { UnitTag } from "../schedule/UnitTag";
import { useRowDrag } from "./ListDrag";
import { IconButton, InlineField, ShotGroup, useRowEditing } from "./rows";

const ICON = { size: 14, strokeWidth: 1.75 } as const;

type SetupBlockProps = {
  listed: ListedSetup;
  scene: Scene;
  project: Project;
  folded: boolean;
  /** Its shots aren't listed, so it doesn't open. */
  fixed: boolean;
  selected: boolean;
  dragDisabled: boolean;
  /** The days it is on, beside the schedule. */
  days?: string;
  children: ReactNode;
};

export function SetupBlock({ listed: { setup, shots, items }, scene, project, folded, fixed, selected, dragDisabled, days, children }: SetupBlockProps) {
  const { id, name, description = "" } = setup;
  const color = setupColor(project, scene, setup);
  const { editing, setEditing, end } = useRowEditing(1);
  const drag = useRowDrag({ type: "setup", id, sceneId: scene.id, label: `Setup ${name}`, toDay: days === undefined ? undefined : items, disabled: dragDisabled });
  const pick = () => useSessionStore.getState().select("setup", id);
  // Its days, or else its shots, which are in sight while it is open.
  const holds = days !== undefined ? days : shots.length === 0 ? "No shots" : folded ? shots.map((item) => item.id).join(" ") : "";
  return (
    <div ref={drag.ref} style={{ ...drag.style, "--unit": color } as CSSProperties} className={drag.dragging ? "setup-folder is-dragging" : "setup-folder"}>
      <div
        role="row"
        tabIndex={0}
        aria-selected={selected}
        data-setup-id={id}
        className={["shot-row setup-row is-setup", selected && "selected", drag.over && "drop-in"].filter(Boolean).join(" ")}
        onPointerDown={drag.onPointerDown}
        onClick={pick}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "F2") {
            e.preventDefault();
            setEditing(0);
          } else if (e.key === "Enter") pick();
        }}
      >
        {fixed ? null : shots.length > 0 ? <UnitFold className="row-btn" name={`setup ${name}`} folded={folded} onFold={(fold) => useSessionStore.getState().setSceneCollapsed(id, fold)} /> : <span className="row-btn" />}
        {drag.grip}
        <UnitTag kind="setup" color={color} />
        <span className="setup-name">{name}</span>
        <span className="setup-about">
          <InlineField
            value={description}
            placeholder="Description"
            label={`Description of setup ${name}`}
            editing={editing === 0}
            onStart={() => {
              pick();
              setEditing(0);
            }}
            onCommit={(text) => commands.applyLinking(setSetupInfo(id, "description", text.trim()))}
            onEnd={end}
          />
        </span>
        <IconButton label={`Duplicate setup ${name}`} className="on-hover" onClick={() => commands.copySetup(id)}>
          <Copy {...ICON} />
        </IconButton>
        <IconButton label={`Delete setup ${name}`} className="on-hover danger" onClick={() => void commands.removeSetup(id)}>
          <Trash2 {...ICON} />
        </IconButton>
        {holds && <span className="row-days">{holds}</span>}
      </div>
      {!folded && <ShotGroup shots={shots}>{children}</ShotGroup>}
    </div>
  );
}
