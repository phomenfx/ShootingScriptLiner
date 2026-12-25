/* What the scene list and the setup list both start with: search, and folding every scene. */
import { ChevronsDownUp, ChevronsUpDown, Search, X } from "lucide-react";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";

export function ListTools({ what, search, onSearch }: { what: string; search: string; onSearch: (text: string) => void }) {
  const scenes = useProjectStore((s) => s.project.scenes);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const { setCollapsedScenes } = useSessionStore.getState();
  return (
    <>
      <label className="scene-search">
        <Search size={14} strokeWidth={1.75} />
        <input type="text" placeholder="Search" aria-label={`Search ${what}`} value={search} onChange={(e) => onSearch(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onSearch("")} />
        {search.trim() !== "" && (
          <button type="button" aria-label="Clear search" title="Clear search" onClick={() => onSearch("")}>
            <X size={13} strokeWidth={1.75} />
          </button>
        )}
      </label>
      <button
        type="button"
        className="tool-btn icon"
        title="Collapse all"
        aria-label="Collapse all scenes"
        disabled={scenes.length > 0 && scenes.every((scene) => collapsed[scene.id])}
        onClick={() => setCollapsedScenes(scenes.map((scene) => scene.id))}
      >
        <ChevronsDownUp size={15} strokeWidth={1.75} />
      </button>
      <button type="button" className="tool-btn icon" title="Expand all" aria-label="Expand all scenes" disabled={Object.keys(collapsed).length === 0} onClick={() => setCollapsedScenes([])}>
        <ChevronsUpDown size={15} strokeWidth={1.75} />
      </button>
    </>
  );
}
