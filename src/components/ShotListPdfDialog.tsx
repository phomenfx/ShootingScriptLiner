/*
 * Export shot list PDF: columns, paper, scale and which shots. The choices are
 * remembered for next time.
 */
import { useEffect, useState } from "react";
import * as commands from "../commands";
import type { ShotListPdfOptions } from "../model/shotListPdf";
import { usePrefsStore } from "../stores/prefsStore";
import { useProjectWhile } from "../stores/drawing";
import { useSessionStore } from "../stores/sessionStore";
import { ExportDialog, PaperSelect, SceneChoices, ShotKindChoices } from "./exportParts";

const FONTS = ["Arial", "Calibri", "Georgia", "Courier New", "Consolas"];

export function ShotListPdfDialog() {
  const open = useSessionStore((s) => s.shotListPdfOpen);
  const setOpen = useSessionStore((s) => s.setShotListPdfOpen);
  const project = useProjectWhile(open);
  usePrefsStore((s) => s.shotListPdf);
  useSessionStore((s) => s.exportChoices);
  const options = commands.shotListPdfOptions();
  const set = (patch: Partial<ShotListPdfOptions>) => commands.setExportChoices({ shotListPdf: { ...options, ...patch } });
  const order = usePrefsStore((s) => s.tableColumnOrder);
  const hidden = usePrefsStore((s) => s.hiddenTableColumns);
  const widths = usePrefsStore((s) => s.tableColumnWidths);

  const all = commands.shotListPdfColumnChoices();
  const chosen = commands.shotListPdfColumns(options).map((c) => c.id);
  const toggleColumn = (id: string, on: boolean) => {
    const next = on ? [...chosen, id] : chosen.filter((c) => c !== id);
    set({ columns: all.map((c) => c.id).filter((c) => c === "shot" || next.includes(c)) });
  };

  // Page count and columns that don't fit, with the export's own fonts.
  const [summary, setSummary] = useState<{ pages: number; dropped: string[]; scale: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const t = window.setTimeout(() => {
      void commands.shotListPdfSummary(options).then((s) => live && setSummary(s));
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [open, options, project, order, hidden, widths]);

  return (
    <ExportDialog title="Export shot list PDF" open={open} onClose={() => setOpen(false)} defaultsFor="shotListPdf" onExport={() => void commands.exportShotListPdf()}>
      <section className="export-group">
        <h3>Columns</h3>
        <div className="export-checks">
          <button type="button" className="dialog-btn export-small-btn" onClick={() => set({ columns: null })} disabled={options.columns === null}>
            Same as the table
          </button>
        </div>
        <div className="export-checks export-columns">
          {all.map((c) => (
            <label key={c.id}>
              <input type="checkbox" checked={chosen.includes(c.id)} disabled={c.id === "shot"} onChange={(ev) => toggleColumn(c.id, ev.target.checked)} />
              {c.label}
            </label>
          ))}
        </div>
        <p className="export-note">Columns print in the table's order and widths. Drag headers in the table to change them.</p>
        <div className="export-checks">
          <label>
            <input type="checkbox" checked={options.checkbox} onChange={(ev) => set({ checkbox: ev.target.checked })} />
            Tick box for each shot
          </label>
          <label>
            <input type="checkbox" checked={options.colorDot} onChange={(ev) => set({ colorDot: ev.target.checked })} />
            Shot color
          </label>
          <label>
            <input type="checkbox" checked={options.wrap} onChange={(ev) => set({ wrap: ev.target.checked })} />
            Wrap long text
          </label>
        </div>
      </section>

      <section className="export-group">
        <h3>Page</h3>
        <div className="export-checks">
          <PaperSelect value={options.paper} onChange={(paper) => set({ paper })} />
          <label>
            <input type="radio" checked={options.landscape} onChange={() => set({ landscape: true })} />
            Landscape
          </label>
          <label>
            <input type="radio" checked={!options.landscape} onChange={() => set({ landscape: false })} />
            Portrait
          </label>
        </div>
        <div className="export-checks">
          <span className="export-label">Scale</span>
          <label>
            <input type="radio" checked={options.fit} onChange={() => set({ fit: true })} />
            Fit to page width
          </label>
          <label>
            <input type="radio" checked={!options.fit} onChange={() => set({ fit: false })} />
            <input
              type="number"
              className="export-range export-num"
              min={25}
              max={300}
              step={5}
              value={options.scalePct}
              onFocus={() => set({ fit: false })}
              onChange={(ev) => {
                const v = Number(ev.target.value);
                if (Number.isFinite(v) && v > 0) set({ fit: false, scalePct: Math.min(300, Math.max(25, v)) });
              }}
            />
            %
          </label>
        </div>
        <div className="export-checks">
          <span className="export-label">Text</span>
          <select value={options.font} onChange={(ev) => set({ font: ev.target.value })} aria-label="Font">
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <label>
            <input
              type="number"
              className="export-range export-num"
              min={5}
              max={24}
              step={0.5}
              value={options.fontSizePt}
              onChange={(ev) => {
                const v = Number(ev.target.value);
                if (Number.isFinite(v) && v > 0) set({ fontSizePt: Math.min(24, Math.max(5, v)) });
              }}
            />
            pt at 100%
          </label>
        </div>
        <div className="export-checks">
          <span className="export-label">Group</span>
          <label>
            <input type="radio" checked={options.groupBy === "scene"} onChange={() => set({ groupBy: "scene" })} />
            By scene
          </label>
          <label>
            <input type="radio" checked={options.groupBy === "date"} onChange={() => set({ groupBy: "date" })} />
            By scheduled date
          </label>
          <label>
            <input type="checkbox" checked={options.newPagePerGroup} onChange={(ev) => set({ newPagePerGroup: ev.target.checked })} />
            {options.groupBy === "date" ? "New page for each day" : "New page for each scene"}
          </label>
        </div>
        <div className="export-checks">
          <label>
            <input type="checkbox" checked={options.titles} onChange={(ev) => set({ titles: ev.target.checked })} />
            Title, date and page numbers
          </label>
        </div>
      </section>

      <section className="export-group">
        <h3>Shots</h3>
        <ShotKindChoices project={project} value={options} onChange={set} />
        <SceneChoices project={project} label="Scenes" value={options.sceneIds} onChange={(sceneIds) => set({ sceneIds })} />
        <div className="export-checks">
          <label>
            <input type="checkbox" checked={options.includeHidden} onChange={(ev) => set({ includeHidden: ev.target.checked })} />
            Include shots hidden on the script
          </label>
        </div>
      </section>

      <p className="import-summary">
        {summary
          ? `${summary.pages} ${summary.pages === 1 ? "page" : "pages"} at ${Math.round(summary.scale * 100)}%.`
          : "Working out the pages…"}
        {summary && summary.dropped.length > 0 && (
          <span className="export-warning">
            {" "}
            Too wide for the page, left out: {summary.dropped.join(", ")}. Lower the scale, use landscape or larger paper, or choose Fit to page width.
          </span>
        )}
      </p>
    </ExportDialog>
  );
}
