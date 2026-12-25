/* The frames of the scene in a row, under the one being drawn on. */
import { Plus } from "lucide-react";
import { memo, useEffect, useRef } from "react";
import * as commands from "../../commands";
import { findFrame, frameLabel } from "../../model/frames";
import { frameIdOf } from "../../model/sheets";
import type { Frame, Project } from "../../model/types";
import { useSheetRef } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";
import { FrameThumb } from "./FramesView";

export function FrameStrip() {
  const project = useProjectStore((s) => s.project);
  const openId = frameIdOf(useSheetRef());
  const found = findFrame(project, openId);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [openId]);
  if (!found) return null;
  return (
    <div className="frame-strip" ref={row} role="group" aria-label="Frames of this scene">
      {found.scene.frames!.map((frame) => (
        <StripFrame key={frame.id} project={project} frame={frame} label={frameLabel(project, frame.id)} open={frame.id === openId} />
      ))}
      <button type="button" className="frame-strip-add" title="Add a frame after this one" aria-label="Add a frame after this one" onClick={commands.newFrameHere}>
        <Plus size={16} strokeWidth={1.75} />
      </button>
    </div>
  );
}

type StripFrameProps = { project: Project; frame: Frame; label: string; open: boolean };

/** Drawn again only when something it shows changed, so drawing on one frame leaves the rest alone. */
const StripFrame = memo(
  function StripFrame({ project, frame, label, open }: StripFrameProps) {
    return (
      <button type="button" className={open ? "frame-strip-item on" : "frame-strip-item"} aria-current={open} title={`Frame ${label}`} onClick={() => commands.openFrame(frame.id)}>
        <FrameThumb project={project} frame={frame} />
        <span>{label}</span>
      </button>
    );
  },
  (a: StripFrameProps, b: StripFrameProps) => a.frame === b.frame && a.label === b.label && a.open === b.open && a.project.settings === b.project.settings && a.project.assets === b.project.assets
);
