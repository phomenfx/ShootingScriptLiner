import { FileImage, FileText, LayoutGrid } from "lucide-react";
import { useSessionStore, type BoardView } from "../../stores/sessionStore";

const VIEWS: { id: BoardView; label: string; title: string; Icon: typeof LayoutGrid }[] = [
  { id: "frames", label: "Frames", title: "Frames, linked to shots", Icon: LayoutGrid },
  { id: "sheets", label: "Sheets", title: "Your frames on pages, as they print", Icon: FileText },
  { id: "pages", label: "Board PDFs", title: "Storyboards from a PDF, to box frames on, and pages to draw on", Icon: FileImage },
];

/** Storyboards tab: the frames by scene, as printed pages, or pages for free drawing. */
export function BoardSwitch() {
  const view = useSessionStore((s) => s.boardView);
  return (
    <div className="pf-segmented board-switch" role="group" aria-label="Storyboards view">
      {VIEWS.map(({ id, label, title, Icon }) => (
        <button key={id} type="button" aria-pressed={view === id} className={view === id ? "on" : undefined} title={title} onClick={() => useSessionStore.getState().setBoardView(id)}>
          <Icon size={14} strokeWidth={1.75} />
          {label}
        </button>
      ))}
    </div>
  );
}
