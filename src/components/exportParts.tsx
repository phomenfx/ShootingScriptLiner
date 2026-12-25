/* What the export dialogs have in common: the card with its buttons, and the choices of paper, shots and scenes. */
import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import * as commands from "../commands";
import { sceneNumber } from "../model/numbering";
import { PAPERS, type PaperId } from "../model/printLayout";
import { choiceEntries } from "../model/registry";
import type { Project } from "../model/types";

export function ExportDialog({
  title,
  open,
  onClose,
  defaultsFor,
  disabled,
  onExport,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  /** Which choices "Save as my defaults" keeps. Without it there is no such button. */
  defaultsFor?: "linedPdf" | "shotListPdf";
  disabled?: boolean;
  onExport: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(now) => !now && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card import-dialog pdf-export-dialog" aria-describedby={undefined}>
          <Dialog.Title className="import-title">{title}</Dialog.Title>
          <div className="import-body">{children}</div>
          <div className="dialog-buttons">
            {defaultsFor && (
              <button type="button" className="dialog-btn dialog-btn-left" title="New projects start with these choices. They are also saved with this project." onClick={() => commands.saveExportDefaults(defaultsFor)}>
                Save as my defaults
              </button>
            )}
            <button type="button" className="dialog-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="dialog-btn dialog-btn-primary"
              autoFocus
              disabled={disabled}
              onClick={() => {
                onClose();
                onExport();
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

export function PaperSelect({ value, onChange }: { value: PaperId; onChange: (paper: PaperId) => void }) {
  return (
    <>
      <span className="export-label">Paper</span>
      <select value={value} aria-label="Paper" onChange={(ev) => onChange(ev.target.value as PaperId)}>
        {PAPERS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
    </>
  );
}

type Skips = { skipStatus: string[]; skipPriority: string[] };

/** Which statuses and priorities go in: every one but those skipped. */
export function ShotKindChoices({ project, value, onChange }: { project: Project; value: Skips; onChange: (patch: Partial<Skips>) => void }) {
  const row = (label: string, list: "status" | "priority", key: keyof Skips) => (
    <div className="export-checks">
      <span className="export-label">{label}</span>
      {choiceEntries(list, project.settings.lists).map((e) => (
        <label key={e.key}>
          <input
            type="checkbox"
            checked={!value[key].includes(e.key)}
            onChange={(ev) => onChange({ [key]: ev.target.checked ? value[key].filter((k) => k !== e.key) : [...value[key], e.key] })}
          />
          {e.label}
        </label>
      ))}
    </div>
  );
  return (
    <>
      {row("Status", "status", "skipStatus")}
      {row("Priority", "priority", "skipPriority")}
    </>
  );
}

/** All scenes, or the ones ticked. */
export function SceneChoices({ project, label, value, onChange }: { project: Project; label?: string; value: string[] | null; onChange: (sceneIds: string[] | null) => void }) {
  return (
    <div className="export-checks export-scenes">
      {label && <span className="export-label">{label}</span>}
      <label>
        <input type="checkbox" checked={value === null} onChange={(ev) => onChange(ev.target.checked ? null : project.scenes.map((s) => s.id))} />
        All scenes
      </label>
      {value !== null &&
        project.scenes.map((scene, i) => (
          <label key={scene.id}>
            <input type="checkbox" checked={value.includes(scene.id)} onChange={(ev) => onChange(ev.target.checked ? [...value, scene.id] : value.filter((id) => id !== scene.id))} />
            {sceneNumber(project, i)}. {[scene.heading.indicator, scene.heading.location].filter(Boolean).join(" ") || "Scene"}
            {scene.heading.time ? ` - ${scene.heading.time}` : ""}
          </label>
        ))}
    </div>
  );
}
