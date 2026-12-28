/* Add coverage: a pattern, who is in the scene, and the shots that makes. */
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import * as commands from "../commands";
import { BUILT_IN_PATTERNS, plannedShots } from "../model/coveragePatterns";
import { sceneNumber } from "../model/numbering";
import { sceneTitle } from "../model/projectCheck";
import type { Scene } from "../model/types";
import { usePrefsStore } from "../stores/prefsStore";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import { TagInput } from "./properties/ListFields";

export function CoverageDialog() {
  const sceneId = useSessionStore((s) => s.coverageFor);
  const project = useProjectStore((s) => s.project);
  const close = () => useSessionStore.getState().setCoverageFor(null);
  const index = project.scenes.findIndex((s) => s.id === sceneId);
  const scene = project.scenes[index];
  return (
    <Dialog.Root open={!!scene} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card import-dialog coverage-dialog" aria-describedby={undefined}>
          {scene && <CoverageBody key={scene.id} scene={scene} number={sceneNumber(project, index)} close={close} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CoverageBody({ scene, number, close }: { scene: Scene; number: string; close: () => void }) {
  const patterns = usePrefsStore((s) => s.coveragePatterns) ?? BUILT_IN_PATTERNS;
  const [picked, setPicked] = useState(0);
  const [people, setPeople] = useState<string[] | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let gone = false;
    // Names typed before the script has been read are kept.
    void commands.peopleOfScene(scene.id).then((found) => !gone && setPeople((typed) => typed ?? found));
    return () => void (gone = true);
  }, [scene.id]);

  const pattern = patterns[Math.min(picked, patterns.length - 1)];
  const planned = pattern ? plannedShots(pattern, people ?? []) : [];
  const keep = () => {
    const at = commands.keepPattern(scene.id, number);
    if (at === undefined) return setMessage("Give this scene's shots a shot type first.");
    setPicked(at);
    setMessage("Kept. Rename or change it under Edit patterns.");
  };
  return (
    <>
      <Dialog.Title className="import-title">Add coverage to {sceneTitle(number, scene).replace(/^S/, "s")}</Dialog.Title>
      <div className="import-body">
        <div className="coverage-patterns" role="radiogroup" aria-label="Pattern">
          {patterns.map((one, i) => (
            <label key={i} className={one === pattern ? "coverage-pattern on" : "coverage-pattern"}>
              <input type="radio" name="coverage-pattern" checked={one === pattern} onChange={() => setPicked(i)} />
              <span>{one.name || "Untitled"}</span>
              <small>{one.shots.map((shot) => shot.type).join(", ")}</small>
            </label>
          ))}
          {patterns.length === 0 && <p className="export-note">No patterns. Add one under Edit patterns.</p>}
        </div>
        <div>
          <span className="coverage-label">Who is in it</span>
          <TagInput values={people ?? []} label="Who is in the scene" placeholder={people?.length ? "Add…" : "Type a name…"} suggestions={commands.castList()} onChange={setPeople} />
        </div>
        <div>
          <span className="coverage-label">{planned.length === 1 ? "The shot" : `The ${planned.length} shots`}</span>
          <ol className="coverage-shots">
            {planned.map((shot, i) => (
              <li key={i}>
                <strong>{shot.type}</strong> {shot.people.join(", ")}
              </li>
            ))}
          </ol>
        </div>
        {message && (
          <p className="export-note" role="status">
            {message}
          </p>
        )}
      </div>
      <div className="dialog-buttons">
        <button
          type="button"
          className="dialog-btn dialog-btn-left"
          onClick={() => {
            close();
            useSessionStore.getState().setSettingsOpen(true, "coverage");
          }}
        >
          Edit patterns…
        </button>
        <button type="button" className="dialog-btn" disabled={scene.shots.length === 0} title="Makes a pattern of the shots this scene has now" onClick={keep}>
          Keep this scene as a pattern
        </button>
        <button type="button" className="dialog-btn" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="dialog-btn dialog-btn-primary"
          disabled={planned.length === 0}
          onClick={() => {
            close();
            commands.addPlannedShots(scene.id, planned);
          }}
        >
          {planned.length === 1 ? "Add 1 shot" : `Add ${planned.length} shots`}
        </button>
      </div>
    </>
  );
}
