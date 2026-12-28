import * as Dialog from "@radix-ui/react-dialog";
import {
  Search,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, } from "react";
import { loadBundledFonts } from "../../lib/fonts";
import { useSessionStore } from "../../stores/sessionStore";
import type { Section } from "./fields";
import { columnsSection, generalSection, shotsSection, suggestionsSection, coverageSection, scriptDrawingSection } from "./projectSections";
import { captionsSection, markDefaultsSection } from "./markSections";
import { appearanceSection, autosaveSection, interactionSection, performanceSection, shortcutsSection, settingsFileSection, aboutSection } from "./preferenceSections";
import { useSettingsParts } from "./useSettingsParts";

export function SettingsDialog() {
  const open = useSessionStore((s) => s.settingsOpen);
  const setOpen = useSessionStore((s) => s.setSettingsOpen);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState("general");
  const [, setFontsReady] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) void loadBundledFonts().then(() => setFontsReady(true));
    else setQuery("");
  }, [open]);

  const parts = useSettingsParts();
  const sections: Section[] = [
    generalSection(parts),
    shotsSection(parts),
    columnsSection(parts),
    suggestionsSection(parts),
    captionsSection(parts),
    markDefaultsSection(parts),
    scriptDrawingSection(parts),
    appearanceSection(parts),
    autosaveSection(parts),
    interactionSection(parts),
    coverageSection(parts),
    performanceSection(parts),
    shortcutsSection(),
    settingsFileSection(),
    aboutSection(),
  ];

  const needle = query.trim().toLowerCase();
  const shown = sections
    .map((section) => ({
      ...section,
      rows:
        !needle || section.title.toLowerCase().includes(needle)
          ? section.rows
          : section.rows.filter((row) => `${row.label} ${row.hint ?? ""}`.toLowerCase().includes(needle)),
    }))
    .filter((section) => section.rows.length > 0);

  const jumpTo = (id: string) => {
    setActive(id);
    scroller.current?.querySelector(`#settings-${id}`)?.scrollIntoView({ block: "start" });
  };

  // Opened at a section (the ? key opens Shortcuts).
  const openSection = useSessionStore((s) => s.settingsSection);
  useEffect(() => {
    if (!open || !openSection) return;
    const frame = requestAnimationFrame(() => {
      setQuery("");
      jumpTo(openSection);
      useSessionStore.setState({ settingsSection: null });
    });
    return () => cancelAnimationFrame(frame);
  });

  /** The list on the left follows whichever section is at the top of the page. */
  const onScroll = () => {
    const box = scroller.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top + 24;
    let current = shown[0]?.id ?? active;
    for (const section of shown) {
      const el = box.querySelector(`#settings-${section.id}`);
      if (el && el.getBoundingClientRect().top <= top) current = section.id;
    }
    if (current !== active) setActive(current);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card settings" aria-describedby={undefined}>
          <header className="settings-head">
            <Dialog.Title className="settings-title">Settings</Dialog.Title>
            <label className="settings-search">
              <Search size={14} strokeWidth={1.75} />
              <input type="search" placeholder="Search settings" aria-label="Search settings" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Dialog.Close className="panel-icon-btn" aria-label="Close settings" title="Close">
              <X size={16} strokeWidth={1.75} />
            </Dialog.Close>
          </header>
          <div className="settings-body">
            <nav className="settings-nav" aria-label="Settings sections">
              {(["Project", "Preferences"] as const).map((group) => (
                <div key={group}>
                  <p className="settings-nav-group">
                    {group}
                    <span>{group === "Project" ? "Saved in the project file" : "Saved in this browser"}</span>
                  </p>
                  {sections
                    .filter((section) => section.group === group)
                    .map((section) => (
                      <button
                        key={section.id}
                        type="button"
                        className={section.id === active ? "on" : undefined}
                        disabled={!shown.some((sh) => sh.id === section.id)}
                        onClick={() => jumpTo(section.id)}
                      >
                        {section.icon}
                        {section.title}
                      </button>
                    ))}
                </div>
              ))}
            </nav>
            <div className="settings-page" ref={scroller} onScroll={onScroll}>
              {shown.length === 0 && <p className="settings-empty">No settings match "{query}".</p>}
              {shown.map((section) => (
                <section key={section.id} id={`settings-${section.id}`} className="settings-section-block">
                  <h3>
                    {section.title} <span>{section.group}</span>
                  </h3>
                  {section.intro && <p className="settings-intro">{section.intro}</p>}
                  {section.rows.map((row) => (
                    <div className={`set-row${row.stacked ? " set-row-stacked" : ""}`} key={row.label}>
                      <span className="set-label" title={row.hint}>
                        {row.label}
                      </span>
                      <div className="set-control">{row.control}</div>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
