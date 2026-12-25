/* Says whether what is picked on a plan is shared with the room, and changes that. */
import { Link2, Unlink2 } from "lucide-react";
import * as commands from "../../commands";
import { findSetup } from "../../model/setups";
import type { Mark } from "../../model/types";
import { useSheetRef } from "../../stores/drawing";
import { useProjectStore } from "../../stores/projectStore";

export function SharingBar({ marks }: { marks: Mark[] }) {
  const project = useProjectStore((s) => s.project);
  const ref = useSheetRef();
  const setup = ref?.startsWith("setup:") ? findSetup(project, ref.slice("setup:".length))?.setup : undefined;
  const at = commands.sharingOf(project, setup, marks);
  if (!at) return null;
  const all = at.shared.length + at.own.length + at.versions.length;
  const setups = at.count === 1 ? "1 setup" : `${at.count} setups`;
  const [text, whole] =
    at.shared.length === all
      ? [`In ${setups}`, `Shared in ${at.room} (${setups})`]
      : at.versions.length === all
        ? ["Own version", `${at.setup.name} has its own version`]
        : at.shared.length === 0
          ? [`Only in ${at.setup.name}`]
          : [`${at.shared.length} of ${all} shared`, `${at.shared.length} of ${all} shared in ${at.room}`];
  const Icon = at.shared.length > 0 ? Link2 : Unlink2;
  return (
    <div className="pf-sharing">
      <Icon size={13} strokeWidth={1.75} aria-hidden="true" />
      <span title={whole}>{text}</span>
      {commands.sharingActions(at).map(({ label, short, hint, run }) => (
        <button key={label} type="button" className="pf-btn pf-btn-small" title={`${label}. ${hint}`} onClick={run}>
          {short}
        </button>
      ))}
    </div>
  );
}
