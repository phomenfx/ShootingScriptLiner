/* Coverage check: a light tint over script text that no line covers. */
import { useEffect, useMemo } from "react";
import * as commands from "../../commands";
import { openPassages } from "../../model/coverage";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";

/** While the check is on, reads the text again when another script is loaded. */
export function useCoverageText(file: File | null): void {
  useEffect(() => {
    if (!useSessionStore.getState().coverage.on) return;
    useSessionStore.getState().setCoverage({ text: null });
    if (file) void commands.readCoverageText(file);
  }, [file]);
}

export function OpenPassages({ pageNum }: { pageNum: number }) {
  const lines = useSessionStore((s) => (s.coverage.on ? s.coverage.text?.[pageNum - 1] : undefined));
  return lines?.length ? <Passages pageNum={pageNum} /> : null;
}

function Passages({ pageNum }: { pageNum: number }) {
  const project = useProjectStore((s) => s.project);
  const lines = useSessionStore((s) => s.coverage.text?.[pageNum - 1]);
  const { marks, scenes, script } = project;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only these parts of the project matter
  const open = useMemo(() => openPassages(project, pageNum, lines ?? []), [marks, scenes, script, pageNum, lines]);
  return (
    <div className="open-passages" aria-hidden="true">
      {open.map((box, i) => (
        <div key={i} className="open-passage" style={{ left: `${box.x0 * 100}%`, top: `${box.top * 100}%`, width: `${(box.x1 - box.x0) * 100}%`, height: `${(box.bottom - box.top) * 100}%` }} />
      ))}
    </div>
  );
}
