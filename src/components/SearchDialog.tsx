/* Search everything (Ctrl+Shift+F): type, then pick with the arrows and Enter, or a click. */
import * as Dialog from "@radix-ui/react-dialog";
import { Search } from "lucide-react";
import { useMemo, useState, type KeyboardEvent } from "react";
import * as commands from "../commands";
import { searchAll } from "../model/searchAll";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";

export function SearchDialog() {
  const open = useSessionStore((s) => s.searchOpen);
  const setOpen = useSessionStore((s) => s.setSearchOpen);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        {/* What was picked keeps the focus, not the menu this was opened from. */}
        <Dialog.Content className="dialog-card search-dialog" aria-describedby={undefined} onCloseAutoFocus={(e) => e.preventDefault()}>
          <Dialog.Title className="visually-hidden">Search everything</Dialog.Title>
          <SearchBody close={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SearchBody({ close }: { close: () => void }) {
  const project = useProjectStore((s) => s.project);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const groups = useMemo(() => searchAll(project, query), [project, query]);
  const typed = query.trim();
  const rows = [
    ...groups.flatMap((group) => group.hits.map((hit) => ({ ...hit, run: () => commands.goTo(hit.to) }))),
    ...(typed && project.script ? [{ label: `Find “${typed}” in the script's text`, detail: "", run: () => commands.findOnScript(typed) }] : []),
  ];
  const at = Math.min(active, rows.length - 1);
  const pick = (index: number) => {
    const row = rows[index];
    if (!row) return;
    close();
    row.run();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (by && rows.length > 0) {
      e.preventDefault();
      setActive((at + by + rows.length) % rows.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(at);
    }
  };
  const row = (index: number) => {
    const { label, detail } = rows[index]!;
    return (
      <button
        key={index}
        id={`search-${index}`}
        type="button"
        role="option"
        tabIndex={-1}
        aria-selected={index === at}
        className="search-hit"
        ref={index === at ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
        onMouseMove={() => index !== at && setActive(index)}
        onClick={() => pick(index)}
      >
        <span>{label}</span>
        <small>{detail}</small>
      </button>
    );
  };
  const found = groups.reduce((sum, group) => sum + group.hits.length, 0);
  let next = 0;
  return (
    <>
      <div className="search-box">
        <Search size={16} strokeWidth={1.75} aria-hidden="true" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls="search-hits"
          aria-activedescendant={rows.length > 0 ? `search-${at}` : undefined}
          aria-label="Search scenes, shots, setups, storyboards and notes"
          placeholder="Search scenes, shots, setups, storyboards and notes…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="search-hits" id="search-hits" role="listbox" aria-label="Results">
        {groups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label}>
            <h3>
              {group.label}
              {group.more > 0 && <small> and {group.more} more: type more to narrow it down</small>}
            </h3>
            {group.hits.map(() => row(next++))}
          </div>
        ))}
        {typed && found === 0 && <p className="search-none">Nothing in the project matches.</p>}
        {rows.length > found && row(found)}
      </div>
    </>
  );
}
