/* A setup's floor plan in its form: the room it is in, what is hidden, and the scale. */
import * as commands from "../../commands";
import { formatSize, PLAN_SCALES, scaleSlider } from "../../lib/planSizes";
import { emptyRooms, hiddenItems, roomOf, setupsInRoom } from "../../model/rooms";
import { setupsInScript } from "../../model/setups";
import { findSheet, setupSheet } from "../../model/sheets";
import type { PlanScale, Project, Setup } from "../../model/types";
import { useSheetRef } from "../../stores/drawing";
import { usePrefsStore } from "../../stores/prefsStore";
import { breakUndoGroup } from "../../stores/projectStore";
import { CommitInput, Field, FooterButton, Group, NumberInput, Select } from "./parts";

/** How long one foot or meter is on the page: a slider, and a field for any other length. */
function ScaleLength({ scale, page }: { scale: PlanScale; page: { widthPt: number; heightPt: number } }) {
  const { min, max, step } = scaleSlider(
    scale.unit,
    usePrefsStore((s) => s.lengthUnit)
  );
  const name = scale.unit === "ft" ? "1 foot is" : "1 meter is";
  return (
    <Field label={name} hint="How long it is on the page. What is drawn stays put, and its sizes change." wide>
      <div className="pf-slider">
        <input
          type="range"
          aria-label={`${name}, on the page`}
          min={min}
          max={max}
          step={step}
          value={scale.pt}
          onPointerDown={breakUndoGroup}
          onChange={(e) => commands.setScaleLength(Math.round(Number(e.target.value) / step) * step)}
        />
        <NumberInput label="Length on the page" value={scale.pt} min={0.5} max={720} unit="len" onChange={(pt) => pt && commands.setScaleLength(pt)} />
      </div>
      <p className="pf-none">
        The page covers {formatSize(page.widthPt, scale)} by {formatSize(page.heightPt, scale)}.
      </p>
    </Field>
  );
}

export function RoomFields({ project, setup }: { project: Project; setup: Setup }) {
  const open = useSheetRef() === setupSheet(setup.id);
  const room = roomOf(project, setup);
  const inRoom = room ? setupsInRoom(project, room.id).length : 0;
  const hidden = hiddenItems(project, setup);
  const unused = emptyRooms(project).length;
  const sheet = findSheet(project, setupSheet(setup.id));
  const scale = sheet?.scale;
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
            onChange={(unit) => commands.setPlanScale(unit ? PLAN_SCALES[unit as PlanScale["unit"]] : undefined)}
          />
        </Field>
      )}
      {open && scale && <ScaleLength scale={scale} page={sheet} />}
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
