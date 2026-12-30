import { FileImage, LayoutGrid } from "lucide-react";
import { useSessionStore } from "../../stores/sessionStore";

/** Storyboards tab: the frames in order, or the pages for free drawing. */
export function BoardSwitch() {
  const view = useSessionStore((s) => s.boardView);
  return (
    <div className="pf-segmented board-switch" role="group" aria-label="Storyboards view">
      {(["frames", "pages"] as const).map((id) => {
        const Icon = id === "frames" ? LayoutGrid : FileImage;
        return (
          <button key={id} type="button" aria-pressed={view === id} className={view === id ? "on" : undefined} title={id === "frames" ? "Frames, linked to shots" : "Storyboards from a PDF, to box frames on, and pages to draw on"} onClick={() => useSessionStore.getState().setBoardView(id)}>
            <Icon size={14} strokeWidth={1.75} />
            {id === "frames" ? "Frames" : "Board PDFs"}
          </button>
        );
      })}
    </div>
  );
}
