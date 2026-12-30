/*
 * Settings > Shortcuts: every tool and command with its key. Change listens
 * for the next key (Esc cancels); a key already in use is refused with the
 * name of what has it.
 */
import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { COMMANDS, comboFromEvent, currentBindings, formatCombo, isModifierOnly, shortcutLabel, toolShortcutId, type ShortcutId } from "../lib/shortcuts";
import { has } from "./settings/search";
import { usePrefsStore } from "../stores/prefsStore";
import { DEFAULT_TOOL_KEYBINDS, TOOL_KEYBIND_ORDER } from "../types/toolKeybinds";

const GROUPS: { title: string; ids: ShortcutId[] }[] = [
  { title: "Tools", ids: TOOL_KEYBIND_ORDER.map(toolShortcutId) },
  ...(["File", "Edit", "View"] as const).map((group) => ({ title: group, ids: COMMANDS.filter((c) => c.group === group).map((c) => c.id) })),
];

const defaultKeys = (id: ShortcutId): string[] =>
  id.startsWith("tool.")
    ? [DEFAULT_TOOL_KEYBINDS[id.slice(5) as keyof typeof DEFAULT_TOOL_KEYBINDS].toUpperCase()]
    : COMMANDS.find((c) => c.id === id)!.keys;

/** Every key, or those a search in Settings finds. */
export function ShortcutSettings({ find }: { find: string[] }) {
  const toolKeybinds = usePrefsStore((s) => s.toolKeybinds);
  const overrides = usePrefsStore((s) => s.shortcuts);
  const setShortcut = usePrefsStore((s) => s.setShortcut);
  const resetShortcut = usePrefsStore((s) => s.resetShortcut);
  const resetShortcuts = usePrefsStore((s) => s.resetShortcuts);
  const [listening, setListening] = useState<ShortcutId | null>(null);
  const [error, setError] = useState<{ id: ShortcutId; text: string } | null>(null);
  const bindings = currentBindings(toolKeybinds, overrides);

  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (isModifierOnly(e)) return; // wait for the rest of the key
      if (e.key === "Escape") {
        setListening(null);
        return;
      }
      const reason = setShortcut(listening, comboFromEvent(e));
      setError(reason ? { id: listening, text: reason } : null);
      setListening(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [listening, setShortcut]);

  const changed = (id: ShortcutId) => bindings[id].join() !== defaultKeys(id).join();
  const anyChanged = GROUPS.some((g) => g.ids.some(changed));

  const some = GROUPS.map((g) => ({ ...g, ids: g.ids.filter((id) => has(find, "shortcuts keys", g.title, shortcutLabel(id), ...bindings[id].map((key) => formatCombo(key)))) })).filter((g) => g.ids.length > 0);

  return (
    <div className="tool-keybind-settings">
      {(some.length > 0 ? some : GROUPS).map((group) => (
        <div key={group.title} className="keybind-group">
          <div className="keybind-group-title">{group.title}</div>
          {group.ids.map((id) => (
            <div key={id}>
              <div className="keybind-row">
                <span className="keybind-label">{shortcutLabel(id)}</span>
                {bindings[id].length === 0 ? (
                  <span className="keybind-none">None</span>
                ) : (
                  bindings[id].map((k) => (
                    <kbd key={k} className="keybind-key">
                      {formatCombo(k)}
                    </kbd>
                  ))
                )}
                <button
                  type="button"
                  className={listening === id ? "active" : ""}
                  aria-label={`Change the key for ${shortcutLabel(id)}`}
                  onClick={() => {
                    setError(null);
                    setListening(listening === id ? null : id);
                  }}
                >
                  {listening === id ? "Press a key…" : "Change"}
                </button>
                <button
                  type="button"
                  className="keybind-reset-one"
                  title={`Back to ${defaultKeys(id).map((k) => formatCombo(k)).join(" or ")}`}
                  aria-label={`Reset the key for ${shortcutLabel(id)}`}
                  style={{ visibility: changed(id) ? "visible" : "hidden" }}
                  onClick={() => {
                    resetShortcut(id);
                    setError(null);
                  }}
                >
                  <RotateCcw size={13} strokeWidth={1.75} />
                </button>
              </div>
              {error?.id === id && <p className="keybind-error">{error.text}</p>}
            </div>
          ))}
        </div>
      ))}
      <button
        type="button"
        className="keybind-reset"
        disabled={!anyChanged}
        onClick={() => {
          resetShortcuts();
          setError(null);
          setListening(null);
        }}
      >
        Reset every key to its default
      </button>
    </div>
  );
}
