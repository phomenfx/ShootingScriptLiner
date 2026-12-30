/* The columns of the take table: a shot's takes, or a day's sound with no shot. */
import { fieldOn } from "./shotFields";
import { camerasFromLenses, joined, lensText, splitTags, type TableColumn } from "./shotTable";
import { formatLength, parseLength, ratingLabel, ratingNamed, setTake } from "./takes";
import type { Project, Take, TakeCamera } from "./types";

export type TakeColumn = TableColumn<Take>;

const text = (id: "note" | "soundRoll" | "soundFile" | "scene" | "name", label: string, width: number): TakeColumn => ({
  id,
  label,
  width,
  read: (_p, _s, take) => ({ text: take[id] ?? "" }),
  write: (_p, take, typed) => setTake(take.id, { [id]: typed.trim() }),
});

/** A roll or clip of every camera, "A003; B002", by position. */
const perCamera = (id: "roll" | "clip", label: string): TakeColumn => ({
  id,
  label,
  width: 4.5,
  read: (_p, _s, take) => ({ text: take.cameras.some((camera) => camera[id]) ? take.cameras.map((camera) => camera[id] ?? "").join("; ") : "" }),
  write: (_p, take, typed) => {
    const names = typed.split(";").map((part) => part.trim());
    const count = Math.max(take.cameras.length, typed.trim() ? names.length : 0);
    return setTake(take.id, {
      cameras: Array.from({ length: count }, (_, i): TakeCamera => {
        const { [id]: _before, ...camera } = take.cameras[i] ?? { name: "", lenses: [] };
        return names[i] ? { ...camera, [id]: names[i] } : camera;
      }),
    });
  },
});

const COLUMNS: TakeColumn[] = [
  { id: "take", label: "Take", width: 3, readOnly: true, read: (_p, _s, take) => ({ text: String(take.number ?? "") }) },
  text("name", "Sound of", 10),
  text("scene", "Scene", 3.5),
  { id: "rating", label: "Rating", width: 4.5, read: (p, _s, take) => ({ text: ratingLabel(p, take.rating) }), write: (p, take, typed) => setTake(take.id, { rating: typed ? ratingNamed(p, typed) : undefined }) },
  {
    id: "length",
    label: "Length",
    width: 4,
    read: (_p, _s, take) => ({ text: formatLength(take.seconds) }),
    write: (_p, take, typed) => {
      const seconds = parseLength(typed);
      return seconds === undefined && typed.trim() ? (project) => project : setTake(take.id, { seconds });
    },
  },
  perCamera("roll", "Roll"),
  perCamera("clip", "Clip"),
  text("soundRoll", "Sound roll", 5.25),
  text("soundFile", "Sound file", 5.25),
  {
    id: "lens",
    label: "Lens",
    width: 5,
    read: (_p, _s, take) => ({ text: lensText(take.cameras) }),
    write: (_p, take, typed) => setTake(take.id, { cameras: camerasFromLenses(typed, take.cameras).map((camera, i) => ({ ...take.cameras[i], ...camera })) }),
  },
  { id: "tStop", label: "T-stop", width: 4, read: (_p, _s, take) => ({ text: take.values.tStop ?? "" }), write: (_p, take, typed) => setTake(take.id, { values: { ...take.values, tStop: typed.trim() || undefined } }) },
  { id: "issues", label: "Issues", width: 8, tags: "issues", read: (_p, _s, take) => ({ text: joined(take.issues), chips: take.issues }), write: (_p, take, typed) => setTake(take.id, { issues: splitTags(typed) }) },
  text("note", "Note", 11),
];

/** Those of a sound with no shot, and those of a shot's takes. */
const SOUND = ["name", "scene", "rating", "length", "soundRoll", "soundFile", "issues", "note"];
const SHOT = ["take", "rating", "length", "roll", "clip", "soundRoll", "soundFile", "lens", "tStop", "issues", "note"];

export const takeColumns = (project: Project, sound: boolean): TakeColumn[] =>
  (sound ? SOUND : SHOT).flatMap((id) => ((id === "lens" || id === "tStop") && !fieldOn(project, id) ? [] : COLUMNS.find((column) => column.id === id)!));
