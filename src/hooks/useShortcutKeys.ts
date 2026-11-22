import { currentBindings, formatCombo, type ShortcutId } from "../lib/shortcuts";
import { usePrefsStore } from "../stores/prefsStore";

/** The key a shortcut has now, as it reads on screen ("" when it has none). */
export function keysFor(id: ShortcutId): string {
  const { toolKeybinds, shortcuts } = usePrefsStore.getState();
  const first = currentBindings(toolKeybinds, shortcuts)[id][0];
  return first ? formatCombo(first) : "";
}

/** "Save (Ctrl+S)", or just "Save" when the command has no key. */
export function withKey(text: string, id: ShortcutId, wrap: (keys: string) => string = (k) => `(${k})`): string {
  const keys = keysFor(id);
  return keys ? `${text} ${wrap(keys)}` : text;
}

/** keysFor, redrawing the component when a key is changed in Settings. */
export function useShortcutKeys(): typeof keysFor {
  usePrefsStore((s) => s.shortcuts);
  usePrefsStore((s) => s.toolKeybinds);
  return keysFor;
}
