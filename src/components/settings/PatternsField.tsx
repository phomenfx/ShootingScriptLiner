/** Coverage patterns in Settings: rename, change their shots, add and delete. */
import { X } from "lucide-react";
import { BUILT_IN_PATTERNS, PATTERN_WHO, type CoveragePattern, type PatternWho } from "../../model/coveragePatterns";
import { usePrefsStore } from "../../stores/prefsStore";

function PatternRow({ pattern, types, onChange, onDelete }: { pattern: CoveragePattern; types: string; onChange: (pattern: CoveragePattern) => void; onDelete: () => void }) {
  const { name, shots } = pattern;
  const setShot = (at: number, patch: Partial<CoveragePattern["shots"][number]>) => onChange({ ...pattern, shots: shots.map((shot, i) => (i === at ? { ...shot, ...patch } : shot)) });
  return (
    <div className="set-custom">
      <div className="set-inline">
        <input type="text" className="set-pattern-name" aria-label="Name of the pattern" value={name} onChange={(e) => onChange({ ...pattern, name: e.target.value })} />
        <button type="button" className="dialog-btn" onClick={onDelete}>
          Delete
        </button>
      </div>
      <div className="set-pattern-shots">
        {shots.map((shot, i) => (
          <span className="set-inline" key={i}>
            <input type="text" className="set-short" list={types} aria-label={`Type of shot ${i + 1} in ${name}`} placeholder="WS" value={shot.type} onChange={(e) => setShot(i, { type: e.target.value })} />
            <select aria-label={`Who shot ${i + 1} of ${name} shows`} value={shot.who} onChange={(e) => setShot(i, { who: e.target.value as PatternWho })}>
              {PATTERN_WHO.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <button type="button" className="pf-icon-btn" aria-label={`Remove shot ${i + 1}`} title="Remove" onClick={() => onChange({ ...pattern, shots: shots.filter((_, at) => at !== i) })}>
              <X size={13} strokeWidth={1.75} />
            </button>
          </span>
        ))}
        <button type="button" className="dialog-btn" onClick={() => onChange({ ...pattern, shots: [...shots, { type: "", who: "each" }] })}>
          Add shot
        </button>
      </div>
    </div>
  );
}

export function PatternsField({ types }: { types: string[] }) {
  const own = usePrefsStore((s) => s.coveragePatterns);
  const set = usePrefsStore((s) => s.setCoveragePatterns);
  const patterns = own ?? BUILT_IN_PATTERNS;
  return (
    <div className="set-customs">
      <datalist id="pattern-types">
        {types.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>
      {patterns.map((pattern, i) => (
        <PatternRow key={i} pattern={pattern} types="pattern-types" onChange={(next) => set(patterns.map((one, at) => (at === i ? next : one)))} onDelete={() => set(patterns.filter((_, at) => at !== i))} />
      ))}
      <div className="set-inline">
        <button type="button" className="dialog-btn" onClick={() => set([...patterns, { name: "New pattern", shots: [{ type: "WS", who: "all" }] }])}>
          New pattern
        </button>
        <button type="button" className="dialog-btn" disabled={own === null} title="Goes back to the patterns the app comes with" onClick={() => set(null)}>
          Reset
        </button>
      </div>
    </div>
  );
}
