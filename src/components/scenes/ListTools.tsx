/* What the scene list and the setup list both start with: search, and folding every scene. */
import { ChevronsDownUp, ChevronsUpDown, Search, X } from "lucide-react";
import { useProjectStore } from "../../stores/projectStore";
import { useSessionStore } from "../../stores/sessionStore";
import { ShowMenu, useLevels } from "./ShowMenu";

export function ListTools({ what, search, onSearch, hasSetups }: { what: string; search: string; onSearch: (text: string) => void; hasSetups: boolean }) {
  const scenes = useProjectStore((s) => s.project.scenes);
  const levels = useLevels("outliner", hasSetups);
  // The outermost folders listed.
  const folders = levels.includes("scenes") ? scenes : scenes.flatMap((scene) => scene.setups ?? []);
  const collapsed = useSessionStore((s) => s.collapsedSceneIds);
  const shut = folders.length > 0 && folders.every(({ id }) => collapsed[id]);
  const fold = shut ? "Expand all" : "Collapse all";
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
      {levels.length > 1 && (
        <button type="button" className="tool-btn icon" title={fold} aria-label={fold} onClick={() => setCollapsedScenes(shut ? [] : folders.map(({ id }) => id))}>
          {shut ? <ChevronsUpDown size={15} strokeWidth={1.75} /> : <ChevronsDownUp size={15} strokeWidth={1.75} />}
        </button>
      )}
      {/* Only in the thinnest list, whose title bar has no room for it. */}
      <ShowMenu list="outliner" hasSetups={hasSetups} />
    </>
  );
}
