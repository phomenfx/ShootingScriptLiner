/*
 * Settings > Settings file: saves this browser's preferences as a commented
 * file anyone can edit, and reads one back.
 */
import { useRef, useState } from "react";
import { downloadBlob } from "../../io/projectFiles";
import { fileSettingsOf, readSettingsFile, SETTINGS_FILE_NAME, writeSettingsFile } from "../../lib/settingsFile";
import { usePrefsStore } from "../../stores/prefsStore";

export function exportSettingsFile(): void {
  const text = writeSettingsFile(fileSettingsOf(usePrefsStore.getState()));
  downloadBlob(new Blob([text], { type: "application/json" }), SETTINGS_FILE_NAME);
}

/** Export and Import side by side, with what an import did below them. */
export function SettingsFileControls() {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string; skipped: string[] } | null>(null);

  const read = async (file: File) => {
    try {
      const prefs = usePrefsStore.getState();
      const { settings, applied, skipped } = readSettingsFile(await file.text(), fileSettingsOf(prefs));
      prefs.importSettings(settings);
      setResult({ ok: true, text: `Read ${applied} setting${applied === 1 ? "" : "s"} from ${file.name}.`, skipped });
    } catch (e) {
      setResult({ ok: false, text: e instanceof Error ? e.message : String(e), skipped: [] });
    }
  };

  return (
    <div className="set-file-import">
      <div className="set-file-buttons">
        <button type="button" className="dialog-btn" onClick={exportSettingsFile}>
          Export settings…
        </button>
        <button type="button" className="dialog-btn" onClick={() => input.current?.click()}>
          Import settings…
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".jsonc,.json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      {result && (
        <div className={result.ok ? "set-file-result" : "set-file-result is-error"} role="status">
          <p>{result.text}</p>
          {result.skipped.length > 0 && (
            <>
              <p>Left as they were:</p>
              <ul>
                {result.skipped.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
