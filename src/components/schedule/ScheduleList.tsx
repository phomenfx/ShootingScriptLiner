/* The Scenes panel on the Schedule tab: each scene with its setups, their shots in them, and its loose shots, and the day each is on. */
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { sceneColor } from "../../model/colors";
import { whichDays } from "../../model/schedule";
import { listUnits, type SceneUnits, type Unit } from "../../model/scheduleTable";
import type { Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { Segmented } from "../properties/parts";
import { ListTools } from "../scenes/ListTools";
import { SceneHead } from "../scenes/SceneHead";
import type { Dragged, DropPlace } from "./ScheduleDrag";
import { UnitFold } from "./UnitFold";
import { UnitTag } from "./UnitTag";

export function ScheduleList() {
  const project = useProjectStore((s) => s.project);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const selection = useSessionStore((s) => s.selection);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<"all" | "left">("all");
  const searching = search.trim() !== "";
  const listed = useMemo(() => listUnits(project, search, show === "left"), [project, search, show]);
  const left = useMemo(() => listUnits(project, "", true).reduce((sum, { units }) => sum + units.length, 0), [project]);
  const { setNodeRef, isOver, active } = useDroppable({ id: "schedule-list", data: { type: "list" } satisfies DropPlace });
  const takesOff = isOver && !(active?.data.current as { listed?: boolean } | undefined)?.listed;

  return (
    <div className="scene-panel">
      <div className="scene-tools">
        <ListTools what="setups and shots" search={search} onSearch={setSearch} />
      </div>
      <div className="scene-tools">
        <Segmented
          label="Which to list"
          value={show}
          options={[
            { value: "all", label: "All" },
            { value: "left", label: left > 0 ? `Not on a day · ${left}` : "Not on a day" },
          ]}
          onChange={setShow}
        />
      </div>
      <div className={takesOff ? "scene-list is-over" : "scene-list"} ref={setNodeRef} role="grid" aria-label="Setups and shots to schedule">
        {project.scenes.length === 0 && <p className="scene-list-empty">No scenes yet. Add scenes and shots in the Script tab, then plan their days here.</p>}
        {project.scenes.length > 0 && listed.length === 0 && <p className="scene-list-empty">{searching ? `Nothing matches "${search.trim()}".` : "Everything is on a day."}</p>}
        {listed.map((one) => (
          <SceneGroup
            key={one.scene.id}
            project={project}
            listed={one}
            // While searching, every match is shown.
            folded={(id) => !searching && !!collapsed[id]}
            selectedId={selection?.kind === "setup" || selection?.kind === "shot" ? selection.ids[0] : undefined}
          />
        ))}
      </div>
    </div>
  );
}

type FoldedRows = (id: string) => boolean;

function SceneGroup({ project, listed: { scene, number, units, items }, folded: isFolded, selectedId }: { project: Project; listed: SceneUnits; folded: FoldedRows; selectedId?: string }) {
  const folded = isFolded(scene.id);
  return (
    <div className="scene-block schedule-scene" style={{ "--unit": sceneColor(project, scene) } as CSSProperties}>
      <SceneHead
        scene={scene}
        number={number}
        folded={folded}
        count={0}
        handle={
          <>
            <Handle id={scene.id} items={items} label={`Scene ${number}`} asScene />
            <UnitTag kind="scene" color={sceneColor(project, scene)} />
          </>
        }
      >
        {(folded || units.length === 0) && <Days project={project} items={items} />}
      </SceneHead>
      {!folded && units.length > 0 && (
        <div className="scene-shots">
          {units.map((unit) => (
            <UnitRows key={unit.id} project={project} unit={unit} folded={isFolded(unit.id)} selectedId={selectedId} />
          ))}
        </div>
      )}
    </div>
  );
}

/** A setup and, while it is open, its shots under it. Or a shot without a setup. */
function UnitRows({ project, unit, folded, selectedId }: { project: Project; unit: Unit; folded: boolean; selectedId?: string }) {
  const { id, shots, color } = unit;
  if (unit.kind === "shot") return <UnitRow project={project} unit={unit} selected={id === selectedId} />;
  const holdsPicked = shots.some((shot) => shot.id === selectedId);
  return (
    <div className="setup-folder" style={{ "--unit": color } as CSSProperties}>
      <UnitRow project={project} unit={unit} selected={id === selectedId || (folded && holdsPicked)}>
        {shots.length > 0 && <UnitFold className="row-btn" name={`setup ${unit.name}`} folded={folded} onFold={(fold) => useSessionStore.getState().setSceneCollapsed(id, fold)} />}
      </UnitRow>
      {!folded && shots.map((shot) => <UnitRow key={shot.id} project={project} unit={shot} selected={shot.id === selectedId} />)}
    </div>
  );
}

function UnitRow({ project, unit, selected, children }: { project: Project; unit: Unit; selected: boolean; children?: ReactNode }) {
  const isSetup = unit.kind === "setup";
  const pick = () => useSessionStore.getState().select(unit.kind, unit.id);
  return (
    <div role="row" tabIndex={0} aria-selected={selected} className={["shot-row setup-row", isSetup && "is-setup", selected && "selected"].filter(Boolean).join(" ")} onClick={pick} onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && pick()}>
      {children}
      <Handle id={unit.id} items={unit.items} label={`${isSetup ? "Setup" : "Shot"} ${unit.name}`} />
      <UnitTag kind={unit.kind} color={unit.color} />
      <span className={isSetup ? "setup-name" : "shot-id"}>{unit.name}</span>
      <span className="setup-about">{unit.about}</span>
      <Days project={project} items={unit.items} />
    </div>
  );
}

const Days = ({ project, items }: { project: Project; items: string[] }): ReactNode => <span className="setup-shots">{whichDays(project, items)}</span>;

function Handle({ id, items, label, asScene }: { id: string; items: string[]; label: string; asScene?: boolean }) {
  const { setNodeRef, listeners } = useDraggable({ id: `list:${id}`, data: { type: "items", ids: items, label, asScene, listed: true } satisfies Dragged });
  return (
    <span ref={setNodeRef} className="drag-handle" title="Drag to a day" {...listeners}>
      <GripVertical size={13} strokeWidth={1.75} />
    </span>
  );
}
