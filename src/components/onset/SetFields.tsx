/* The shot's fields under its takes. They show what is planned in gray, and typing in one says what it was filmed with. */
import type { ReactNode } from "react";
import * as commands from "../../commands";
import { followedValues } from "../../model/captions";
import type { FoundShot } from "../../model/edits";
import { framesOf } from "../../model/frames";
import { fieldOn } from "../../model/shotFields";
import { shotIdLabel } from "../../model/shotList";
import { setupOf } from "../../model/setups";
import { filmedValue, isFollowed, plannedValue, setOnSet, type OnSetField } from "../../model/takes";
import type { CameraRow, OnSetValues, Project, ShotOwn } from "../../model/types";
import { breakUndoGroup, useProjectStore } from "../../stores/projectStore";
import { FrameChips } from "../properties/FrameForm";
import { Field, Group, Lockable, LockButton, TextInput } from "../properties/parts";
import { formField, groupIds, type FieldValue } from "../properties/shotFormFields";
import { cameraLabel, CameraRows, FieldInput } from "../properties/shotInputs";

const apply = useProjectStore.getState().apply;
const isEmpty = (value: unknown) => value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

export function SetFields({ project, found }: { project: Project; found: FoundShot }) {
  const { scene, shot, sceneIndex } = found;
  const on = (id: string) => fieldOn(project, id);

  const setup = setupOf(scene, shot);
  const what = !shot.unplanned ? "the plan" : setup ? `setup ${setup.name}` : "the scene";

  /** What a field shows, how it is changed, and its lock when there is a plan to follow. */
  const follow = <K extends OnSetField>(field: K) => {
    // One added on set only follows its setup or scene.
    const planned = shot.unplanned ? (isFollowed(field) ? (followedValues(scene, shot)[field] as OnSetValues[K]) : undefined) : plannedValue(found, field);
    const locked = (shot.unplanned ? shot.own?.[field as keyof ShotOwn] : shot.onSet?.[field]) === undefined;
    const set = (value: OnSetValues[K] | undefined) => apply(setOnSet(shot.id, field, isEmpty(value) && isEmpty(planned) ? undefined : value));
    const onToggle = () => {
      breakUndoGroup();
      set(locked ? structuredClone(planned) : undefined);
      breakUndoGroup();
    };
    return { value: filmedValue(found, field), set, lock: isEmpty(planned) ? undefined : { locked, what, onToggle } };
  };

  const setField = (id: string): ReactNode => {
    if (id === "camera" && (on("camera") || on("lens"))) {
      const { value, set, lock } = follow("cameras");
      return (
        <div className={`pf-field pf-wide ${lock?.locked ? "is-locked" : ""}`} key={id}>
          <span className="pf-label">
            {cameraLabel(project)}
            {lock && (
              <span className="pf-label-end">
                <LockButton {...lock} />
              </span>
            )}
          </span>
          <CameraRows cameras={value ?? []} name={on("camera")} lens={on("lens")} onChange={(rows: CameraRow[]) => set(rows)} />
        </div>
      );
    }
    const f = formField(id);
    if (!f || !on(id)) return null;
    const { value, set, lock } = follow(f.id as OnSetField);
    const input = <FieldInput project={project} field={f} value={value as FieldValue | undefined} onChange={(next) => set(next as never)} />;
    return (
      <Field key={id} label={f.label} wide={f.wide}>
        {lock ? <Lockable {...lock}>{input}</Lockable> : input}
      </Field>
    );
  };

  const group = (title: string, ids = groupIds(title)) => {
    const fields = ids.map(setField);
    return (
      fields.some(Boolean) && (
        <Group name={`onset-${title.toLowerCase()}`} title={title}>
          {fields}
        </Group>
      )
    );
  };

  const others = scene.shots.flatMap((other, i) => (other !== shot && other.onSet?.continuity ? [{ id: other.id, name: shotIdLabel(project, sceneIndex, i), note: other.onSet.continuity }] : []));

  return (
    <div className="onset-fields pf pf-fill" key={shot.id}>
      <div>
        <Group name="onset-continuity" title="Continuity">
          <Field label="To match" hint="What has to match in the scene's other shots" wide>
            <TextInput label="To match" grows value={shot.onSet?.continuity ?? ""} placeholder="Cup in the left hand, coat open…" onChange={(text) => apply(setOnSet(shot.id, "continuity", text || undefined))} />
          </Field>
          {others.length > 0 && (
            <Field label="In the scene's other shots" wide>
              <ul className="onset-notes">
                {others.map(({ id, name, note }) => (
                  <li key={id}>
                    <button type="button" className="table-foot-link" title={`Go to shot ${name}`} onClick={() => commands.pickSetShot(id)}>
                      {name}
                    </button>
                    {note}
                  </li>
                ))}
              </ul>
            </Field>
          )}
          <Field label="Storyboard frames" wide>
            <FrameChips project={project} frames={framesOf(project, shot.id)} />
          </Field>
        </Group>
        {group("Camera")}
        {group("Shot", ["type", "angle", "subject", "additionalInfo", "cast", "notes"])}
      </div>
      <div>
        {group("Sound")}
        {group("Departments")}
      </div>
    </div>
  );
}
