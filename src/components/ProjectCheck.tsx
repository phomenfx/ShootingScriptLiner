/* The project check: what is still open, under the page. Clicking an item goes there. */
import { ChevronDown, ChevronRight, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import * as commands from "../commands";
import type { TextLine } from "../model/findText";
import { checkProject } from "../model/projectCheck";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";

const SHOWN = 60;

type Row = { label: string; detail?: string; onOpen: () => void };

function Group({ label, rows }: { label: string; rows: Row[] }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <section className="check-group">
      <button type="button" className="check-title" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
        {label}
        <span className="check-count">{rows.length}</span>
      </button>
      {open && (
        <div className="check-items">
          {rows.slice(0, SHOWN).map((row, i) => (
            <button key={i} type="button" className="check-item" title={row.detail} onClick={row.onOpen}>
              <strong>{row.label}</strong>
              {row.detail && <span>{row.detail}</span>}
            </button>
          ))}
          {rows.length > SHOWN && <span className="check-more">and {rows.length - SHOWN} more</span>}
        </div>
      )}
    </section>
  );
}

export function ProjectCheck() {
  const open = useSessionStore((s) => s.projectCheckOpen);
  return open ? <Panel /> : null;
}

function Panel() {
  const project = useProjectStore((s) => s.project);
  const file = useSessionStore((s) => s.scriptPdfFile);
  const [text, setText] = useState<TextLine[][] | null>(null);
  useEffect(() => {
    let gone = false;
    setText(null);
    if (file) commands.readCheckText(file).then((read) => !gone && setText(read), () => undefined);
    return () => void (gone = true);
  }, [file]);

  const groups = useMemo(() => checkProject(project), [project]);
  const { marks, scenes, script } = project;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only these parts of the project matter
  const pages = useMemo(() => (text ? commands.openPages(text) : []), [marks, scenes, script, text]);
  const all: { id: string; label: string; rows: Row[] }[] = groups.map(({ id, label, items }) => ({ id, label, rows: items.map((item) => ({ ...item, onOpen: () => commands.goTo(item.to) })) }));
  if (pages.length > 0) {
    all.push({
      id: "text",
      label: "Pages with text no line covers",
      rows: pages.map(({ page, count }) => ({ label: `Page ${page}`, detail: count === 1 ? "1 passage" : `${count} passages`, onOpen: () => commands.showOpenPassages(page, text!) })),
    });
  }
  return (
    <section className="project-check" aria-label="Project check">
      <header>
        <strong>Project check</strong>
        <span>{all.length === 0 ? "" : "Click an item to go to it."}</span>
        <button type="button" className="script-iconbtn" title="Close" onClick={() => commands.setProjectCheck(false)}>
          <X size={15} strokeWidth={1.75} />
        </button>
      </header>
      <div className="check-groups">
        {all.length === 0 && <p className="check-done">{scenes.length === 0 ? "Nothing to check yet: add a scene first." : "Nothing left open."}</p>}
        {all.map(({ id, label, rows }) => (
          <Group key={id} label={label} rows={rows} />
        ))}
      </div>
    </section>
  );
}
