/* A setup's floor plan in its form: the room it is in, what is hidden, and the scale. */
import * as commands from "../../commands";
import { emptyRooms, hiddenItems, roomOf, setupsInRoom } from "../../model/rooms";
import { setupsInScript } from "../../model/setups";
import { findSheet, setupSheet } from "../../model/sheets";
import type { PlanScale, Project, Setup } from "../../model/types";
import { useSheetRef } from "../../stores/drawing";
import { CommitInput, Field, FooterButton, Group, NumberInput, Select } from "./parts";

/** What a scale starts at: a quarter inch to the foot, or half an inch to the meter. */
const SCALES: Record<PlanScale["unit"], PlanScale> = { ft: { unit: "ft", pt: 18 }, m: { unit: "m", pt: 36 } };

export function RoomFields({ project, setup }: { project: Project; setup: Setup }) {
  const open = useSheetRef() === setupSheet(setup.id);
  const room = roomOf(project, setup);
  const inRoom = room ? setupsInRoom(project, room.id).length : 0;
  const hidden = hiddenItems(project, setup);
  const unused = emptyRooms(project).length;
  const scale = findSheet(project, setupSheet(setup.id))?.scale;
  const others = setupsInScript(project).filter((found) => found.setup !== setup && !roomOf(project, found.setup) && !!found.setup.plan?.marks.length);
  const options = [
    { value: "", label: "Its own plan" },
    ...(project.rooms ?? []).map((one) => ({ value: one.id, label: one.name })),
    ...others.map((found) => ({ value: `with:${found.setup.id}`, label: `Same place as ${found.setup.name}` })),
    ...(room ? [] : [{ value: "new", label: "Make this plan a room" }]),
  ];
  return (
    <Group name="setup-plan" title="Floor plan" note={room ? `${room.name}, ${inRoom === 1 ? "1 setup" : `${inRoom} setups`}` : undefined}>
      <Field label="Room" hint="Setups in the same room share its walls, doors, windows, furniture and pictures.">
        <Select label="Room" value={room?.id ?? ""} options={options} onChange={(choice) => commands.setRoom(setup.id, choice)} />
      </Field>
      {room && (
        <Field label="Room name">
          <CommitInput label="Room name" value={room.name} onCommit={(name) => commands.nameRoom(room.id, name)} />
        </Field>
      )}
      {open && (
        <Field label="Scale" hint="Sizes of items and the rulers then show feet or meters.">
          <Select
            label="Scale"
            value={scale?.unit ?? ""}
            options={[
              { value: "", label: "None" },
              { value: "ft", label: "Feet" },
              { value: "m", label: "Meters" },
            ]}
            onChange={(unit) => commands.setPlanScale(unit ? SCALES[unit as PlanScale["unit"]] : undefined)}
          />
        </Field>
      )}
      {open && scale && (
        <Field label={scale.unit === "ft" ? "1 foot is" : "1 meter is"} hint="How long it is on the page.">
          <NumberInput label="Length on the page" value={scale.pt} min={0.5} max={720} unit="len" onChange={(pt) => pt && commands.setPlanScale({ ...scale, pt })} />
        </Field>
      )}
      {(inRoom > 1 || (open && hidden.length > 0) || unused > 0) && (
        <div className="pf-wide pf-row-buttons pf-wraps">
          {inRoom > 1 && (
            <FooterButton title="This setup gets its own copy of the room. Changes there no longer reach the others." onClick={() => commands.separateRoom(setup.id)}>
              Copy the room
            </FooterButton>
          )}
          {open && hidden.length > 0 && <FooterButton onClick={commands.showHiddenHere}>Show {hidden.length === 1 ? "1 hidden item" : `${hidden.length} hidden items`}</FooterButton>}
          {unused > 0 && (
            <FooterButton title="Rooms no setup is in" onClick={commands.deleteEmptyRooms}>
              Delete {unused === 1 ? "1 unused room" : `${unused} unused rooms`}
            </FooterButton>
          )}
        </div>
      )}
    </Group>
  );
}
