import { useEffect, useRef, useState } from "react";
import { UNTITLED } from "../../model/defaults";
import { setName } from "../../model/edits";
import { formatClock } from "../../model/shotTable";
import { breakUndoGroup, isProjectUnsaved, useProjectStore } from "../../stores/projectStore";

/** The project name, centered in the top bar and editable in place, with the unsaved dot. */
export function ProjectName() {
  const name = useProjectStore((s) => s.project.name);
  const unsaved = useProjectStore(isProjectUnsaved);
  const savedAt = useProjectStore((s) => s.savedAt);
  const project = useProjectStore((s) => s.project);
  const apply = useProjectStore((s) => s.apply);
  const [draft, setDraft] = useState(name);
  const cancelled = useRef(false);

  useEffect(() => setDraft(name), [name]);

  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      setDraft(name);
      return;
    }
    const next = draft.trim() || UNTITLED;
    setDraft(next);
    if (next === name) return;
    breakUndoGroup();
    apply(setName(next));
    breakUndoGroup();
  };

  return (
    <div className="topbar-project" title={unsaved ? "Unsaved changes" : undefined}>
      <input
        className="topbar-project-name"
        aria-label="Project name"
        value={draft}
        size={Math.max(8, Math.min(40, draft.length + 1))}
        spellCheck={false}
        // The first click takes the whole name, to type over it. The next one places the cursor.
        onMouseDown={(e) => {
          if (e.button !== 0 || document.activeElement === e.currentTarget) return;
          e.preventDefault();
          e.currentTarget.focus();
          e.currentTarget.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            cancelled.current = true;
            e.currentTarget.blur();
          }
        }}
      />
      {savedAt && <span className="topbar-saved">Saved {formatClock(project, savedAt.getHours() * 60 + savedAt.getMinutes())}</span>}
      {unsaved && <span className="topbar-unsaved" role="img" aria-label="Unsaved changes" />}
    </div>
  );
}
