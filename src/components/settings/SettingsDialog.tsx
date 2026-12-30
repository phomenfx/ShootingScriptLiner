import * as Dialog from "@radix-ui/react-dialog";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadBundledFonts } from "../../lib/fonts";
import { useSessionStore } from "../../stores/sessionStore";
import { ProfileMenu } from "./ProfileMenu";
import { found, saysSo, wordsOf } from "./search";
import { settingsSections } from "./sections";
import { SetRow } from "./SetRow";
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
  const sections = settingsSections(parts);
  const find = wordsOf(query);
  const shown = found(sections, find);
  // A search can leave out the section that was being read.
  const at = shown.some((section) => section.id === active) ? active : shown[0]?.id;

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
              <ProfileMenu parts={parts} />
              {(["Project", "Preferences"] as const).map((group) => (
                <div key={group} className="settings-nav-list">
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
                        className={section.id === at ? "on" : undefined}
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
                    {section.title} <span>{section.saved ?? section.group}</span>
                  </h3>
                  {section.intro && <p className="settings-intro">{section.intro}</p>}
                  {section.rows.map((row) => (
                    <SetRow key={row.label} row={row} find={find} opened={find.length > 0 && !saysSo(find, section, row)} />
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
