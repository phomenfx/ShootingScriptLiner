/*
 * Export the storyboard, setup sheets, setup table and gear list: which of them
 * go in one PDF, and how they are laid out. The choices are remembered with the project.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import * as commands from "../commands";
import type { AddedPages } from "../model/pdfOptions";
import { PAPERS, type PaperId } from "../model/printLayout";
import { FRAMES_PER_PAGE, hasSheets, SHEET_KINDS, type SheetKind, type SheetPdfOptions } from "../model/sheetPdf";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";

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
        <span className="export-label">Paper</span>
        <select value={options.paper} onChange={(ev) => set({ paper: ev.target.value as PaperId })}>
          {PAPERS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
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
    <Dialog.Root open={kinds !== null} onOpenChange={(open) => !open && setKinds(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card import-dialog pdf-export-dialog" aria-describedby={undefined}>
          <Dialog.Title className="import-title">Export storyboard, setups and gear</Dialog.Title>
          <div className="import-body">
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
              <div className="export-checks export-scenes">
                <label>
                  <input type="checkbox" checked={options.sceneIds === null} onChange={(ev) => set({ sceneIds: ev.target.checked ? null : project.scenes.map((s) => s.id) })} />
                  All scenes
                </label>
                {options.sceneIds !== null &&
                  project.scenes.map((scene, i) => (
                    <label key={scene.id}>
                      <input
                        type="checkbox"
                        checked={options.sceneIds!.includes(scene.id)}
                        onChange={(ev) => set({ sceneIds: ev.target.checked ? [...options.sceneIds!, scene.id] : options.sceneIds!.filter((id) => id !== scene.id) })}
                      />
                      {i + 1}. {[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ") || "Scene"}
                      {scene.heading.time ? ` - ${scene.heading.time}` : ""}
                    </label>
                  ))}
              </div>
            </section>
            <p className="import-summary">{pages === null ? "Working out the pages…" : pages === 0 ? "Nothing to print with these choices." : `${pages} ${pages === 1 ? "page" : "pages"}.`}</p>
          </div>
          <div className="dialog-buttons">
            <button type="button" className="dialog-btn" onClick={() => setKinds(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="dialog-btn dialog-btn-primary"
              autoFocus
              disabled={!pages}
              onClick={() => {
                const chosen = kinds ?? [];
                setKinds(null);
                void commands.exportSheets(chosen);
              }}
            >
              Export
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
