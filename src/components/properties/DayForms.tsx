/** The schedule in Properties: the day something is on, and the forms of a day and of a time block. */
import * as commands from "../../commands";
import { formatExcelDate } from "../../lib/dateFormat";
import { DAY_START, dayName, dayTitle, isBlock, placeOf, setDayValue, updateBlock } from "../../model/schedule";
import { fieldOn } from "../../model/shotFields";
import type { Project, ShootDay, TimeBlock } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { CommitInput, Field, Footer, FooterButton, Group, NumberInput, Select, TextInput } from "./parts";

const apply = useProjectStore.getState().apply;

/** Puts items on a day. Those on different days show as that until one is picked. */
export function DayPicker({ project, ids, asScene, label = "Day" }: { project: Project; ids: string[]; /** They are a scene. */ asScene?: boolean; label?: string }) {
  const places = ids.map((id) => placeOf(project, id));
  const on = new Set(places.map((place) => place?.day.id ?? ""));
  const value = on.size > 1 ? "mixed" : ([...on][0] ?? "");
  // A time block is always on a day.
  const isOnlyThere = places.some((place) => place && isBlock(place.day.items[place.index]!));
  return (
    <Select
      label={label}
      value={value}
      options={[
        ...(value === "mixed" ? [{ value: "mixed", label: "Different days" }] : []),
        ...(isOnlyThere ? [] : [{ value: "", label: "Not on a day" }]),
        ...(project.days ?? []).map((day) => ({ value: day.id, label: dayTitle(project, day) })),
        { value: "new", label: "New day" },
      ]}
      onChange={(next) => next !== "mixed" && commands.setDay(ids, next || undefined, asScene)}
    />
  );
}

/** Takes items off their days. On the Schedule tab it is in place of deleting them. */
export function RemoveButton({ project, ids }: { project: Project; ids: string[] }) {
  const on = ids.some((id) => placeOf(project, id));
  return (
    <FooterButton disabled={!on} title={on ? "Takes it off the schedule" : "Not on a day"} onClick={() => commands.takeOff(ids)}>
      Remove
    </FooterButton>
  );
}

export function DayInspector({ project, day }: { project: Project; day: ShootDay }) {
  const set = (field: "date" | "call" | "notes") => (value: string) => apply(setDayValue(day.id, field, value));
  const weekday = formatExcelDate(day.date ?? "", "ddd, mmm d");
  return (
    <>
      <div className="pf-scroll pf-fill">
        <Group name="day" title={dayName(project, day)} note={weekday || day.date}>
          <Field label="Date" hint="Days are in the order of their dates.">
            {/* A date an older project had as words is kept as typed. */}
            <CommitInput label="Date" type={day.date && !weekday ? "text" : "date"} value={day.date ?? ""} onCommit={set("date")} />
          </Field>
          <Field label="Call" hint="When the day starts. The start times follow it.">
            <TextInput label="Call time" type="time" value={day.call ?? DAY_START} onChange={set("call")} />
          </Field>
          <Field label="Notes" wide>
            <TextInput label="Notes" multiline value={day.notes ?? ""} onChange={set("notes")} />
          </Field>
        </Group>
      </div>
      <Footer>
        <FooterButton danger onClick={() => void commands.removeDay(day.id)}>
          Delete day
        </FooterButton>
      </Footer>
    </>
  );
}

export function BlockInspector({ project, block }: { project: Project; block: TimeBlock }) {
  return (
    <>
      <div className="pf-scroll pf-fill">
        <Group name="block" title="Time block">
          <Field label="Reason" wide>
            <TextInput label="Reason" value={block.reason} placeholder="Lunch, company move, rehearsal…" onChange={(reason) => apply(updateBlock(block.id, (now) => ({ ...now, reason })))} />
          </Field>
          <Field label="Day">
            <DayPicker project={project} ids={[block.id]} />
          </Field>
          {fieldOn(project, "estimatedMinutes") && (
            <Field label="Est. time">
              <NumberInput label="Time in minutes" value={block.minutes} min={0} max={9999} step={5} unit="min" onChange={(minutes) => minutes !== undefined && apply(updateBlock(block.id, (now) => ({ ...now, minutes })))} />
            </Field>
          )}
        </Group>
      </div>
      <Footer>
        <FooterButton onClick={() => commands.copyBlock(block.id)}>Duplicate</FooterButton>
        <RemoveButton project={project} ids={[block.id]} />
      </Footer>
    </>
  );
}
