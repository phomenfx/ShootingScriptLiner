/* After a script update: the marks that need a look, one at a time, with why. */
import { Check, ChevronDown, ChevronUp, X } from "lucide-react";
import * as commands from "../../commands";
import { shotName } from "../../model/captions";
import { findShot } from "../../model/edits";
import type { Mark, Project } from "../../model/types";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";

const KIND = { line: "Line", text: "Note", shape: "Shape", image: "Picture" };

function nameOf(project: Project, mark: Mark | undefined): string {
  if (!mark) return "Deleted";
  const found = mark.kind !== "image" && mark.shotId ? findShot(project, mark.shotId) : undefined;
  return `${KIND[mark.kind]}${found ? ` ${shotName(project, found)}` : ""}, page ${mark.page}`;
}

export function CheckBar() {
  const { items, index } = useSessionStore((s) => s.toCheck);
  const project = useProjectStore((s) => s.project);
  const item = items[index];
  if (!item) return null;
  const only = items.length === 1;
  return (
    <div className="find-bar" role="region" aria-label="Marks to check">
      <span className="find-count">
        Check {index + 1} of {items.length}
      </span>
      <span className="check-reason" aria-live="polite">
        <strong>{nameOf(project, project.marks.find((mark) => mark.id === item.id))}:</strong> {item.reason}
      </span>
      <button type="button" className="pf-btn pf-btn-small" title="Take it off this list and go to the next" onClick={commands.markChecked}>
        <Check size={14} strokeWidth={1.75} aria-hidden="true" /> Looks right
      </button>
      <button type="button" className="script-iconbtn" title="Previous" disabled={only} onClick={() => commands.stepCheck(-1)}>
        <ChevronUp size={15} strokeWidth={1.75} />
      </button>
      <button type="button" className="script-iconbtn" title="Next" disabled={only} onClick={() => commands.stepCheck(1)}>
        <ChevronDown size={15} strokeWidth={1.75} />
      </button>
      <button type="button" className="script-iconbtn" title="Close this list" onClick={commands.stopChecking}>
        <X size={15} strokeWidth={1.75} />
      </button>
    </div>
  );
}
