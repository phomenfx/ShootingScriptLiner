/** The schedule in Properties: the day something is on, and the forms of a day and of a time block. */
import { X } from "lucide-react";
import * as commands from "../../commands";
import { castList } from "../../commands/coveragePatterns";
import { formatExcelDate } from "../../lib/dateFormat";
import { addCast, dayCast, removeCast, setCastCall } from "../../model/dayCast";
import { clockMinutes, DAY_START, dayName, dayPlans, dayTitle, everyTime, isAgain, isBlock, itemId, placeOf, rowOf, setDayValue, setOwnMinutes, setupItems, takesFirstTime, targetOf, updateBlock } from "../../model/schedule";
import { findSetup } from "../../model/setups";
import { formatClock, parseClock } from "../../model/shotTable";
import { fieldOn } from "../../model/shotFields";
import type { Project, ShootDay, TimeBlock } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { onSchedule, useSessionStore } from "../../stores/sessionStore";
import { TagInput } from "./ListFields";
import { CommitInput, Field, Footer, FooterButton, Group, Lockable, NumberInput, Select, TextInput } from "./parts";

const apply = useProjectStore.getState().apply;

/** The items of the row picked on the schedule, when it is of these shots or setups. What is there more than once is changed row by row. */
export function usePickedItems(project: Project, ids: string[]): string[] | undefined {
  const schedule = useSessionStore(onSchedule);
  const row = rowOf(project, useSessionStore((s) => s.dayRow));
  const items = row?.items.filter((item) => ids.includes(targetOf(item))) ?? [];
  return schedule && items.length > 0 ? items.map(itemId) : undefined;
}

/** Puts shots, setups or a scene on a day. Those on different days show as that until one is picked. */
export function DayPicker({ project, ids, asScene, label = "Day" }: { project: Project; ids: string[]; /** They are a scene. */ asScene?: boolean; label?: string }) {
  const picked = usePickedItems(project, ids);
  const places = (picked ?? ids.flatMap((id) => (placeOf(project, id) ? everyTime(project, [id]) : [id]))).map((id) => placeOf(project, id));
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
      onChange={(next) => next !== "mixed" && (picked ? commands.setDay(picked, next || undefined, asScene) : commands.setOnlyDay(ids, next || undefined, asScene))}
    />
  );
}

/** The estimated time of a shot or setup, or of the picked row when that is on the schedule again, which can take its own. */
export function TimeField({ project, id, minutes, hint, onChange }: { project: Project; id: string; minutes?: number; hint?: string; onChange: (minutes: number | undefined) => void }) {
  const picked = usePickedItems(project, setupOrShot(project, id));
  const row = picked && rowOf(project, useSessionStore.getState().dayRow);
  if (!row || !isAgain(row)) {
    return (
      <Field label="Est. time" hint={hint}>
        <NumberInput label="Estimated time in minutes" value={minutes} min={0} max={9999} unit="min" allowEmpty onChange={onChange} />
      </Field>
    );
  }
  const follows = takesFirstTime(row);
  const set = (value: number | undefined) => apply(setOwnMinutes(row, value));
  return (
    <Field label="Est. time" hint="Only for this time on the schedule.">
      <Lockable locked={follows} what="the first time" onToggle={() => set(follows ? (row.minutes ?? 0) : undefined)}>
        <NumberInput label="Estimated time in minutes, this time" value={row.minutes} min={0} max={9999} unit="min" allowEmpty onChange={set} />
      </Lockable>
    </Field>
  );
}

/** A shot, or what stands for a setup on a day. */
function setupOrShot(project: Project, id: string): string[] {
  const found = findSetup(project, id);
  return found ? setupItems(found.scene, found.setup) : [id];
}

/** Takes the picked row off its day, or shots, setups or a scene off all of theirs. On the schedule it is in place of deleting them. */
export function RemoveButton({ project, ids }: { project: Project; ids: string[] }) {
  const items = usePickedItems(project, ids) ?? everyTime(project, ids);
  const on = items.length > 0;
  return (
    <FooterButton disabled={!on} title={on ? "Takes it off the schedule" : "Not on a day"} onClick={() => commands.takeOff(items)}>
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
            <ClockInput project={project} label="Call time" value={day.call ?? DAY_START} onChange={set("call")} />
          </Field>
          <Field label="Notes" wide>
            <TextInput label="Notes" multiline value={day.notes ?? ""} onChange={set("notes")} />
          </Field>
        </Group>
        {fieldOn(project, "cast") && <CastGroup project={project} day={day} />}
      </div>
      <Footer>
        <FooterButton danger onClick={() => void commands.removeDay(day.id)}>
          Delete day
        </FooterButton>
      </Footer>
    </>
  );
}

/** A time of day, typed in either clock and shown in the project's. */
function ClockInput({ project, label, value, onChange }: { project: Project; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <CommitInput
      label={label}
      value={formatClock(project, clockMinutes(value))}
      onCommit={(text) => {
        const time = parseClock(text);
        if (time || !text) onChange(time ?? "");
        else useSessionStore.getState().flashNotice({ text: `Type a time, like ${formatClock(project, clockMinutes("09:30"))}`, brief: true });
      }}
    />
  );
}

/** Who is needed that day and when. Those in its shots are there already. */
function CastGroup({ project, day }: { project: Project; day: ShootDay }) {
  const cast = dayCast(dayPlans(project).find((plan) => plan.day === day)!);
  const there = new Set(cast.map(({ name }) => name.toLowerCase()));
  const add = (names: string[]) => apply((p) => names.reduce((now, name) => addCast(day.id, name)(now), p));
  return (
    <Group name="dayCast" title="Cast">
      <div className="pf-field pf-wide">
        {cast.map(({ name, call, own }) => (
          <div className="pf-cast" key={name}>
            <span title={name}>{name}</span>
            <Lockable locked={!own} what="the day's call" onToggle={() => apply(setCastCall(day.id, name, own ? undefined : call))}>
              <ClockInput project={project} label={`Call time of ${name}`} value={call} onChange={(value) => apply(setCastCall(day.id, name, value || undefined))} />
            </Lockable>
            <button type="button" className="pf-icon-btn" title="Remove from this day" aria-label={`Remove ${name} from this day`} onClick={() => apply(removeCast(day.id, name))}>
              <X size={13} strokeWidth={1.75} />
            </button>
          </div>
        ))}
        <TagInput values={[]} label="Add cast" suggestions={castList().filter((name) => !there.has(name.toLowerCase()))} onChange={add} />
      </div>
    </Group>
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
