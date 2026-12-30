/*
 * The export window, laid out like Settings: what there is to export on the
 * left, and its choices on the right. They are remembered with the project.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, Camera, Clapperboard, FileText, LayoutGrid, ListChecks, Package, Table2, X } from "lucide-react";
import { useEffect, useState } from "react";
import * as commands from "../../commands";
import type { ExportExtra } from "../../commands";
import { EXPORTS, nothingFor, type ExportKind } from "../../model/exports";
import { markPrints, pagesToKeep } from "../../model/pdfOptions";
import { reportDays } from "../../model/takeExports";
import type { Project } from "../../model/types";
import { usePrefsStore } from "../../stores/prefsStore";
import { useProjectWhile } from "../../stores/drawing";
import { useSessionStore } from "../../stores/sessionStore";
import type { Row } from "../settings/fields";
import { SetRow } from "../settings/SetRow";
import { linedRows, scheduleRows, shotListRows } from "./listRows";
import { gearRows, reportRows, setupRows, storyboardRows, takeRows } from "./sheetRows";

const ICON = { size: 15, strokeWidth: 1.75 } as const;
const ICONS: Record<ExportKind, React.ReactNode> = {
  lined: <FileText {...ICON} />,
  shotList: <Table2 {...ICON} />,
  schedule: <CalendarDays {...ICON} />,
  storyboard: <LayoutGrid {...ICON} />,
  setups: <Camera {...ICON} />,
  gear: <Package {...ICON} />,
  takes: <Clapperboard {...ICON} />,
  dayReport: <ListChecks {...ICON} />,
};
const NO_FIND: string[] = [];
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ExportWindow() {
  const kind = useSessionStore((s) => s.exporting);
  const project = useProjectWhile(kind !== null);
  return (
    <Dialog.Root open={kind !== null} onOpenChange={(open) => !open && useSessionStore.getState().setExporting(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card settings export-window" aria-describedby={undefined}>
          <header className="settings-head">
            <Dialog.Title className="settings-title">Export</Dialog.Title>
            <Dialog.Close className="panel-icon-btn" aria-label="Close export" title="Close">
              <X size={16} strokeWidth={1.75} />
            </Dialog.Close>
          </header>
          {kind && <ExportBody kind={kind} project={project} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ExportBody({ kind, project }: { kind: ExportKind; project: Project }) {
  const show = useSessionStore.getState().setExporting;
  // What prints goes by these.
  const choices = useSessionStore((s) => s.exportChoices);
  const defaults = usePrefsStore((s) => s.exports);
  const [picked, setPicked] = useState<ExportExtra>({ also: [] });
  // A report is of one day: the last with something to say, until another is picked.
  const extra = kind === "dayReport" && picked.day === undefined ? { ...picked, day: lastDay(project) } : picked;
  const nothing = nothingFor(project, kind);
  const summary = useSummary(kind, project, extra, [choices, defaults, extra.day, extra.also]);
  const { label, choices: group } = EXPORTS.find(({ id }) => id === kind)!;

  return (
    <>
      <div className="settings-body">
        <nav className="settings-nav" aria-label="What to export">
          <div className="settings-nav-list">
            {EXPORTS.map((one) => {
              const none = nothingFor(project, one.id);
              return (
                <button key={one.id} type="button" className={one.id === kind ? "on" : undefined} aria-current={one.id === kind || undefined} disabled={!!none && one.id !== kind} title={none} onClick={() => (setPicked({ also: [] }), show(one.id))}>
                  {ICONS[one.id]}
                  {one.label}
                </button>
              );
            })}
          </div>
        </nav>
        <div className="settings-page">
          <section key={kind} className="settings-section-block">
            <h3>{label}</h3>
            {rowsFor(kind, project, { value: extra, set: (patch) => setPicked({ ...extra, ...patch }) }).map((row) => (
              <SetRow key={row.label} row={row} find={NO_FIND} opened />
            ))}
          </section>
        </div>
      </div>
      <footer className="export-foot">
        {group && (
          <button type="button" className="dialog-btn" title="New projects start with these choices. They are also saved with this project." onClick={() => commands.saveExportDefaults(group)}>
            Save as my defaults
          </button>
        )}
        <p role="status">
          {nothing ?? summary.text}
          {summary.dropped && !nothing && <span className="export-warning"> {summary.dropped}</span>}
        </p>
        <Dialog.Close className="dialog-btn">Cancel</Dialog.Close>
        <button
          type="button"
          className="dialog-btn dialog-btn-primary"
          autoFocus
          disabled={!!nothing || summary.none}
          onClick={() => {
            show(null);
            void commands.exportDocument(kind, extra);
          }}
        >
          Export
        </button>
      </footer>
    </>
  );
}

function rowsFor(kind: ExportKind, project: Project, extra: { value: ExportExtra; set: (patch: Partial<ExportExtra>) => void }): Row[] {
  if (kind === "lined") return linedRows(project);
  if (kind === "shotList") return shotListRows(project);
  if (kind === "schedule") return scheduleRows(project);
  if (kind === "storyboard") return storyboardRows(project, extra);
  if (kind === "setups") return setupRows(project, extra);
  if (kind === "gear") return gearRows(project, extra);
  return kind === "takes" ? takeRows(project, extra) : reportRows(project, extra);
}

const lastDay = (project: Project): string | undefined => {
  const days = reportDays(project);
  return (days.filter(({ id }) => id && project.takes?.some((take) => take.dayId === id)).at(-1) ?? days[0])?.id;
};

/* ---------- what will come out ---------- */

type Summary = { text: string; dropped?: string; /** Nothing would print. */ none?: boolean };

/** Said before anything is exported: how many pages, and what is left out of them. */
function useSummary(kind: ExportKind, project: Project, extra: ExportExtra, on: unknown[]): Summary {
  const [counted, setCounted] = useState<Summary | null>(null);
  const isList = kind === "lined" || commands.isSpreadsheet(kind);
  useEffect(() => {
    if (isList) return;
    let live = true;
    setCounted(null);
    // Choices often change several at a time.
    const t = window.setTimeout(() => {
      void commands.exportSummary(kind as Exclude<ExportKind, "lined" | "takes">, extra).then(({ pages, dropped, scale }) => {
        if (!live) return;
        const size = scale && kind !== "dayReport" ? ` at ${Math.round(scale * 100)}%` : "";
        setCounted({
          text: pages === 0 ? "Nothing to print with these choices." : `${plural(pages, "page")}${size}.`,
          none: pages === 0,
          ...(dropped.length > 0 && { dropped: `Too wide for the page, left out: ${dropped.join(", ")}.` }),
        });
      });
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [kind, project, isList, ...on]); // eslint-disable-line react-hooks/exhaustive-deps
  if (kind === "lined") return linedSummary(project);
  if (kind === "takes") {
    const count = (project.takes ?? []).filter((take) => extra.day === undefined || (take.dayId ?? "") === extra.day).length;
    return { text: `${plural(count, "take")}.`, none: count === 0 };
  }
  return isList ? { text: "" } : (counted ?? { text: "Working out the pages…", none: true });
}

function linedSummary(project: Project): Summary {
  const options = commands.linedPdfOptions();
  const eyes = new Map(project.scenes.flatMap((scene) => scene.shots.map((shot) => [shot.id, shot.visible && scene.visible] as const)));
  const shown = (mark: Project["marks"][number]) => mark.kind === "image" || !mark.shotId || (eyes.get(mark.shotId) ?? true);
  const printed = project.marks.filter((mark) => shown(mark) && markPrints(project, mark, options));
  const count = (kind: string) => printed.filter((mark) => mark.kind === kind).length;
  const pageCount = project.script?.pageCount ?? 0;
  const pages = pageCount ? pagesToKeep(project, options, pageCount, shown).length : 0;
  return { text: `${plural(count("line"), "line")}, ${plural(count("text"), "note")} and ${plural(count("shape"), "shape")} on ${plural(pages, "page")}${options.add.length > 0 ? ", and the pages added" : ""}.`, none: pages === 0 };
}
