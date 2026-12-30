/*
 * In place of Properties on the On set tab: the shot that is up, its takes, and the
 * fields it is filmed with. Or the day's sound with no shot.
 */
import { Check, Plus, Square, Timer, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import * as commands from "../../commands";
import { fieldOn } from "../../model/shotFields";
import { choiceEntries } from "../../model/registry";
import { shotText } from "../../model/scheduleTable";
import { shotIdLabel } from "../../model/shotList";
import { formatLength, parseLength, ratingsOf, setTake } from "../../model/takes";
import type { Take } from "../../model/types";
import { withKey } from "../../hooks/useShortcutKeys";
import { takesNow, useOnSet } from "../../stores/onSet";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { TagPicker } from "../properties/ListFields";
import { CommitInput, Field, Segmented, Select, TextInput } from "../properties/parts";
import { UnitTag } from "../schedule/UnitTag";
import { SetFields } from "./SetFields";
import { TakeTable } from "./TakeTable";

const RATING_KEYS = ["rateBest", "rateGood", "rateOkay", "rateBad"] as const;

const apply = useProjectStore.getState().apply;

export function TakePanel() {
  const project = useProjectStore((s) => s.project);
  const takeId = useSessionStore((s) => s.takeId);
  const now = useOnSet();
  const { found, sound } = now;
  const { takes, take } = takesNow(project, now, takeId);
  const shotId = found?.shot.id;

  // The shot that is up is the one selected, so it stays in hand on the other tabs.
  useEffect(() => {
    if (!shotId) return;
    const { selection: picked } = useSessionStore.getState();
    if (picked?.kind !== "shot" || picked.ids[0] !== shotId) commands.pickSetShot(shotId);
    commands.showShotLines(shotId);
  }, [shotId]);

  if (!found && !sound)
    return (
      <div className="take-panel">
        <div className="pdf-placeholder-inner">
          <p className="pdf-placeholder-title">No shot to film here</p>
          <p>Pick another day, or add shots in the Script tab.</p>
        </div>
      </div>
    );

  return (
    <div className="take-panel">
      <header className="take-head">
        {found ? (
          <>
            <UnitTag kind="shot" color={found.shot.color} />
            <b>{shotIdLabel(project, found.sceneIndex, found.shotIndex)}</b>
            <span className="setup-about">{shotText(found.shot)}</span>
            {fieldOn(project, "status") && (
              <Select
                label="Status"
                value={found.shot.status}
                options={choiceEntries("status", project.settings.lists).map((entry) => ({ value: entry.key, label: entry.label }))}
                onChange={(status) => commands.setShotStatus(found.shot.id, status)}
              />
            )}
            <button type="button" className="tool-btn" title={withKey("Sets this shot as filmed and goes to the next one left", "filmedNext")} onClick={commands.filmedAndNext}>
              <Check size={13} strokeWidth={2} /> Filmed, next shot
            </button>
          </>
        ) : (
          <>
            <b>Sound only</b>
            <span className="setup-about">Room tone, wild lines and anything else with no shot</span>
          </>
        )}
      </header>
      <div className="take-scroll">
        <div className="take-bar pf">
          <button type="button" className="tool-btn take-new" title={withKey(sound ? "New recording" : "New take", "newTake")} onClick={commands.newTake}>
            <Plus size={14} strokeWidth={2} /> {sound ? "New recording" : "New take"}
          </button>
          {take && <TakeTools key={take.id} take={take} sound={sound} ratings={ratingsOf(project)} />}
        </div>
        {take && <TakeTable key={sound ? "sound" : shotId} project={project} takes={takes} take={take} sound={sound} />}
        {found && <SetFields project={project} found={found} />}
      </div>
    </div>
  );
}

/** The take in hand: how it went, how long it was, and what was wrong with it. */
function TakeTools({ take, sound, ratings }: { take: Take; sound: boolean; ratings: { value: string; label: string }[] }) {
  const set = (patch: Partial<Take>) => apply(setTake(take.id, patch));
  const what = sound ? "recording" : `take ${take.number ?? ""}`.trim();
  return (
    <>
      {!sound && <b className="take-name">Take {take.number}</b>}
      <Segmented
        label={`Rating of ${what}`}
        value={take.rating ?? ""}
        options={ratings.map((one, i) => ({ ...one, title: withKey(one.label, RATING_KEYS[i]!) }))}
        onChange={commands.rateTake}
      />
      <TakeLength take={take} />
      <button type="button" className="tool-btn icon" title={`Delete ${what}`} aria-label={`Delete ${what}`} onClick={() => commands.removeTake(take.id)}>
        <Trash2 size={14} strokeWidth={1.75} />
      </button>
      <div className="take-fields">
        {sound && (
          <Field label="Sound of">
            <TextInput label="Sound of" value={take.name} placeholder="Room tone, a wild line…" onChange={(name) => set({ name })} />
          </Field>
        )}
        <Field label="Issues">
          <TagPicker field="issues" values={take.issues ?? []} label="Add an issue" onChange={(issues) => set({ issues })} />
        </Field>
        <Field label="Note">
          <TextInput label="Note" grows value={take.note ?? ""} onChange={(note) => set({ note })} />
        </Field>
      </div>
    </>
  );
}

/** How long a take was: typed, or timed with Start and Stop. */
function TakeLength({ take }: { take: Take }) {
  const timer = useSessionStore((s) => (s.takeTimer?.id === take.id ? s.takeTimer : null));
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!timer) return;
    const count = () => setSeconds((Date.now() - timer.from) / 1000);
    count();
    const each = setInterval(count, 250);
    return () => clearInterval(each);
  }, [timer]);
  return (
    <div className="take-length">
      {timer ? (
        <span className="pf-input take-running" role="timer">
          {formatLength(seconds)}
        </span>
      ) : (
        <CommitInput
          label="Length"
          value={formatLength(take.seconds)}
          placeholder="Length"
          onCommit={(text) => {
            const seconds = parseLength(text);
            if (seconds === undefined && text) useSessionStore.getState().flashNotice("Type a length, like 1:20.");
            else commands.applySchedule(setTake(take.id, { seconds }));
          }}
        />
      )}
      <button type="button" className="tool-btn" title={withKey(timer ? "Stops timing and keeps the length" : "Times this take", "takeTimer")} onClick={() => (timer ? commands.stopTake() : commands.startTake(take.id))}>
        {timer ? <Square size={11} strokeWidth={2} fill="currentColor" /> : <Timer size={13} strokeWidth={1.75} />} {timer ? "Stop" : "Start"}
      </button>
    </div>
  );
}
