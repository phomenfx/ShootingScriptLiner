/*
 * The shot list says what a shot was filmed with in place of its plan, where
 * the two differ. Typing in such a box changes what it was filmed with, and
 * clearing it brings the plan back.
 */
import { findShot, updateShot } from "./edits";
import type { TableColumn } from "./shotTable";
import { isFollowed, setOnSet, type OnSetField } from "./takes";
import type { Shot } from "./types";

/** The shot as if what it was filmed with had been the plan. */
const asFilmed = (shot: Shot, field: OnSetField): Shot => {
  const value = { [field]: shot.onSet![field] };
  return isFollowed(field) ? { ...shot, own: { ...shot.own, ...value } } : { ...shot, ...value };
};

export function withFilmed(column: TableColumn): TableColumn {
  const field = (column.id === "camera" || column.id === "lens" ? "cameras" : column.id) as OnSetField;
  const read: TableColumn["read"] = (project, scene, shot) => {
    const plan = column.read(project, scene, shot);
    if (shot.onSet?.[field] === undefined) return plan;
    const filmed = column.read(project, scene, asFilmed(shot, field));
    return filmed.text === plan.text ? plan : { ...filmed, planned: plan.text };
  };
  return {
    ...column,
    read,
    write:
      column.write &&
      ((project, shot, text) => {
        const found = findShot(project, shot.id);
        if (!found || read(project, found.scene, shot).planned === undefined) return column.write!(project, shot, text);
        if (!text.trim()) return setOnSet(shot.id, field, undefined);
        // Typed as if it were the plan, then kept as what it was filmed with.
        const before = asFilmed(shot, field);
        const as = updateShot(shot.id, () => before)(project);
        const after = findShot(column.write!(as, before, text)(as), shot.id)!.shot;
        return setOnSet(shot.id, field, (isFollowed(field) ? after.own?.[field] : after[field as keyof Shot]) as never);
      }),
  };
}
