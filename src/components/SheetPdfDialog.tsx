/*
 * Export the storyboard, setup sheets, setup table and gear list: which of them
 * go in one PDF, and how they are laid out. The choices are remembered with the project.
 */
import { useEffect, useState } from "react";
import * as commands from "../commands";
import type { AddedPages } from "../model/pdfOptions";
import { FRAMES_PER_PAGE, hasSheets, type PageDirection, SHEET_KINDS, type SheetKind, type SheetPdfOptions } from "../model/sheetPdf";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import { ExportDialog, PaperSelect, SceneChoices } from "./exportParts";

const DIRECTIONS: { id: PageDirection; label: string }[] = [
  { id: "auto", label: "Automatic" },
  { id: "landscape", label: "Landscape" },
  { id: "portrait", label: "Portrait" },
];

/** The choices for the kinds that are ticked. Also in the lined PDF's dialog. */
export function SheetChoices({ kinds }: { kinds: AddedPages[] }) {
  const project = useProjectStore((s) => s.project);
  useSessionStore((s) => s.exportChoices);
  const options = commands.sheetPdfOptions();
  const set = (patch: Partial<SheetPdfOptions>) => commands.setExportChoices({ sheetPdf: { ...options, ...patch } });
  const has = (...wanted: SheetKind[]) => wanted.some((kind) => kinds.includes(kind));
  const tick = (key: "sceneOnNewPage" | "boards" | "rooms" | "sizes", label: string) => (
    <label>
      <input type="checkbox" checked={options[key]} onChange={(ev) => set({ [key]: ev.target.checked })} />
      {label}
    </label>
  );
  if (!has("storyboard", "setups", "setupTable", "gear")) return null;
  return (
    <>
      <div className="export-checks">
        <PaperSelect value={options.paper} onChange={(paper) => set({ paper })} />
      </div>
      <div className="export-checks">
        <span className="export-label">Direction</span>
        <div className="export-directions">
          {SHEET_KINDS.filter(({ id }) => has(id)).map(({ id, label }) => (
            <label key={id} title={id === "storyboard" ? "Automatic turns the page whichever way makes the frames biggest" : undefined}>
              {label}
              <select value={options.direction[id]} onChange={(ev) => set({ direction: { ...options.direction, [id]: ev.target.value as PageDirection } })}>
                {DIRECTIONS.filter((one) => id === "storyboard" || one.id !== "auto").map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </div>
      {has("storyboard") && (
        <>
          <div className="export-checks">
            <span className="export-label">Storyboard</span>
            <select
              value={options.framesPerPage}
              aria-label="Frames on a page"
              onChange={(ev) => set({ framesPerPage: Number(ev.target.value) as SheetPdfOptions["framesPerPage"] })}
            >
              {FRAMES_PER_PAGE.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1 frame" : `${n} frames`} on a page
                </option>
              ))}
            </select>
            {tick("sceneOnNewPage", "New page for each scene")}
            {!!project.boards?.length && tick("boards", "Whole pages, after the frames")}
          </div>
          <p className="export-note">The words under each frame are the ones picked under Fields in the Storyboards tab.</p>
        </>
      )}
      {has("setups", "setupTable") && (
        <div className="export-checks">
          <span className="export-label">Setups</span>
          <label>
            <input type="radio" checked={options.setupOrder === "script"} onChange={() => set({ setupOrder: "script" })} />
            Script order
          </label>
          <label>
            <input type="radio" checked={options.setupOrder === "shooting"} onChange={() => set({ setupOrder: "shooting" })} />
            Shooting order
          </label>
          {has("setups") && !!project.rooms?.length && tick("rooms", "A page for each room, with every camera")}
          {has("setups") && tick("sizes", "Lengths of walls")}
        </div>
      )}
      {has("gear") && <p className="export-note">The gear list adds up cameras, lenses, support, lights needed and grip gear for each shoot day. Write 2x before an item for two of it.</p>}
    </>
  );
}

export function SheetPdfDialog() {
  const kinds = useSessionStore((s) => s.sheetPdfKinds);
  const setKinds = useSessionStore((s) => s.setSheetPdfKinds);
  const project = useProjectStore((s) => s.project);
  useSessionStore((s) => s.exportChoices);
  const options = commands.sheetPdfOptions();
  const set = (patch: Partial<SheetPdfOptions>) => commands.setExportChoices({ sheetPdf: { ...options, ...patch } });

  const [pages, setPages] = useState<number | null>(null);
  useEffect(() => {
    if (!kinds) return;
    let live = true;
    const t = window.setTimeout(() => {
      void commands.sheetPdfPageCount(kinds, options).then((n) => live && setPages(n));
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [kinds, options, project]);

  return (
    <ExportDialog title="Export storyboard, setups and gear" open={kinds !== null} onClose={() => setKinds(null)} disabled={!pages} onExport={() => void commands.exportSheets(kinds ?? [])}>
      <section className="export-group">
        <h3>What to print</h3>
        <div className="export-checks">
          {SHEET_KINDS.map(({ id, label }) => {
            const there = hasSheets(project, id);
            return (
              <label key={id} title={there ? undefined : "There is nothing to print yet"}>
                <input
                  type="checkbox"
                  checked={there && !!kinds?.includes(id)}
                  disabled={!there}
                  onChange={(ev) => setKinds(ev.target.checked ? [...(kinds ?? []), id] : (kinds ?? []).filter((one) => one !== id))}
                />
                {label}
              </label>
            );
          })}
        </div>
        <p className="export-note">These go in one PDF. To put them with the script, use Export lined PDF.</p>
      </section>
      <section className="export-group">
        <h3>Layout</h3>
        <SheetChoices kinds={kinds ?? []} />
      </section>
      <section className="export-group">
        <h3>Scenes</h3>
        <SceneChoices project={project} value={options.sceneIds} onChange={(sceneIds) => set({ sceneIds })} />
      </section>
      <p className="import-summary">{pages === null ? "Working out the pages…" : pages === 0 ? "Nothing to print with these choices." : `${pages} ${pages === 1 ? "page" : "pages"}.`}</p>
    </ExportDialog>
  );
}
