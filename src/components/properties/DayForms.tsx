/** The day something is on, picked from the schedule's. */
import * as commands from "../../commands";
import { dayTitle, placeOf } from "../../model/schedule";
import type { Project } from "../../model/types";
import { Select } from "./parts";

/** Puts items on a day. Those on different days show as that until one is picked. */
export function DayPicker({ project, ids, label = "Day" }: { project: Project; ids: string[]; label?: string }) {
  const on = new Set(ids.map((id) => placeOf(project, id)?.day.id ?? ""));
  const value = on.size > 1 ? "mixed" : ([...on][0] ?? "");
  return (
    <Select
      label={label}
      value={value}
      options={[
        ...(value === "mixed" ? [{ value: "mixed", label: "Different days" }] : []),
        { value: "", label: "Not on a day" },
        ...(project.days ?? []).map((day) => ({ value: day.id, label: dayTitle(project, day) })),
        { value: "new", label: "New day" },
      ]}
      onChange={(next) => next !== "mixed" && commands.setDay(ids, next || undefined)}
    />
  );
}
