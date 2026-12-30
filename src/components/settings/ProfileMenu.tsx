/** The profile at the top of Settings: pick one for this project, keep your own, and choose what new projects start with. */
import { ChevronDown } from "lucide-react";
import { useRef, useState } from "react";
import * as commands from "../../commands";
import { BUILT_IN_PROFILES, nameProblem, profileChanged, profileNamed } from "../../model/profiles";
import { Menu, type MenuEntry } from "../topbar/Menu";
import type { SettingsParts } from "./useSettingsParts";

export function ProfileMenu({ parts: { project, prefs } }: { parts: SettingsParts }) {
  const [name, setName] = useState<string | null>(null);
  const naming = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { profiles, newProfile } = prefs;
  const current = project.settings.profile;
  const mine = profileNamed(profiles, current);
  const changed = profileChanged(project, profiles);
  const problem = name?.trim() ? nameProblem(profiles, name) : null;

  const change = (one: string) => {
    setError(null);
    commands.switchProfile(one);
  };
  const pick = (one: string): MenuEntry => ({ kind: "radio", label: one, checked: one === current && !changed, onSelect: () => change(one) });
  const start = (one: string): MenuEntry => ({ kind: "radio", label: one, checked: one === newProfile, onSelect: () => prefs.setNewProfile(one) });
  const every = [...profiles, ...BUILT_IN_PROFILES].map((one) => one.name);

  const copyFrom = async () => {
    setError(null);
    const file = await commands.pickFile(".zip,.json,application/zip,application/json");
    try {
      if (file) await commands.copySettingsFrom(file);
    } catch (e) {
      setError(`${file!.name} can't be used. ${e instanceof Error ? e.message : ""}`);
    }
  };
  const save = () => {
    if (!name?.trim() || problem) return;
    commands.keepProfile(name);
    setName(null);
    setError(null);
  };

  const entries: MenuEntry[] = [
    ...(profiles.length > 0 ? [{ kind: "label" as const, label: "Yours" }, ...profiles.map((one) => pick(one.name))] : []),
    { kind: "label", label: "Built in, columns only" },
    ...BUILT_IN_PROFILES.map((one) => pick(one.name)),
    { kind: "separator" },
    { label: "Save as a new profile…", onSelect: () => setName("") },
    ...(mine
      ? [
          { label: `Update ${mine.name}`, onSelect: () => commands.keepProfile(mine.name) },
          { label: `Delete ${mine.name}…`, onSelect: () => void commands.removeProfile(mine.name) },
        ]
      : []),
    { label: "Copy from a project file…", onSelect: () => void copyFrom() },
    { kind: "separator" },
    { kind: "sub", label: "New projects start with", entries: every.map(start) },
  ];

  return (
    <div className="set-profile">
      <span className="settings-nav-group">Profile</span>
      <Menu
        triggerClassName="dialog-btn set-profile-btn"
        triggerLabel={`Profile: ${current ?? "none"}${changed ? ", changed" : ""}`}
        trigger={
          <>
            <span>{current ?? "Choose a profile"}</span>
            {changed && <small>changed</small>}
            <ChevronDown size={14} strokeWidth={1.75} />
          </>
        }
        entries={entries}
        onClosed={(e) => {
          if (!naming.current) return;
          e.preventDefault();
          naming.current.focus();
        }}
      />
      {name !== null && (
        <form
          className="set-profile-name"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            ref={naming}
            type="text"
            aria-label="Name of the new profile"
            placeholder="Name"
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.stopPropagation();
              e.preventDefault();
              setName(null);
            }}
          />
          <button type="submit" className="dialog-btn" disabled={!name.trim() || !!problem}>
            Save
          </button>
          <button type="button" className="dialog-btn" onClick={() => setName(null)}>
            Cancel
          </button>
        </form>
      )}
      {(problem ?? error) && <small role="alert">{problem ?? error}</small>}
    </div>
  );
}
