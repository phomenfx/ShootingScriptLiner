import { useState } from "react";
import { clockMinutes } from "../../model/schedule";
import { formatClock, parseClock } from "../../model/shotTable";
import type { Project } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";
import { CommitInput } from "./parts";

type Props = {
  project: Project;
  label: string;
  /** As "07:30". Missing: the usual time shows in gray. */
  value: string | undefined;
  usual?: string;
  id?: string;
  onChange: (value: string) => void;
};

/** A time of day, typed in either clock and shown in the project's. */
export function ClockInput({ project, label, value, usual, id, onChange }: Props) {
  // In a dialog the answer to a bad time stands beside the box, as notices are behind it.
  const [wrong, setWrong] = useState(false);
  const show = (time: string | undefined) => (time ? formatClock(project, clockMinutes(time)) : "");
  const example = `Type a time, like ${show("09:30")}`;
  return (
    <>
      <CommitInput
        id={id}
        label={label}
        value={show(value)}
        placeholder={show(usual)}
        onCommit={(text) => {
          const time = parseClock(text);
          const ok = !!time || !text;
          setWrong(!ok);
          if (ok) onChange(time ?? "");
          else if (!usual) useSessionStore.getState().flashNotice({ text: example, brief: true });
        }}
      />
      {usual && wrong && <small role="alert">{example}</small>}
    </>
  );
}
