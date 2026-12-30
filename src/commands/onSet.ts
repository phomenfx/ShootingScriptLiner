/** The On set tab: which shot is up, its takes and their length, and shots nobody planned. */
import type { PickKeys } from "../lib/picking";
import { createShot } from "../model/defaults";
import { updateShot, type Edit } from "../model/edits";
import { sceneNumber } from "../model/numbering";
import { addTake, addUnplanned, dayOn, deleteTake, firstOn, nextSound, nextTake, nextToFilm, setTake } from "../model/takes";
import { onSetNow, takesNow } from "../stores/onSet";
import { pick, pickedIn } from "./picking";
import { applySchedule } from "./schedule";
import { project, session } from "./shared";
import { showTab } from "./sheets";
import { turnToShot } from "./view";

/** The date here, as YYYY-MM-DD. */
function today(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** Puts a shot up. The day stays while the shot is on it. */
export function pickSetShot(shotId: string, dayId = onSetNow(project(), session()).dayId): void {
  session().setOnSet({ onSetDay: dayOn(project(), shotId, dayId) ?? "", shotBefore: shotId, soundOnly: false, takeId: null });
  session().select("shot", shotId);
}

/** Picks several shots of the day's list. The one that is up stays up while it is one of them. */
export function pickSetShots(shotId: string, order: string[], keys: PickKeys): void {
  const up = onSetNow(project(), session()).found?.shot.id;
  if (!up) return pickSetShot(shotId);
  pick("shot", shotId, order, keys);
  const ids = pickedIn("shot");
  if (ids.length === 0) session().select("shot", up);
  else if (ids.includes(up)) session().selectMany("shot", [up, ...ids.filter((id) => id !== up)]);
}

/** Turns the script to a shot's first line, without changing what is selected. */
export function showShotLines(shotId: string): void {
  const mark = turnToShot(shotId);
  if (mark) session().setOnSet({ lookAt: mark.id });
}

/** Opens a shot on the On set tab, on one of its days. */
export function openOnSet(shotId: string, dayId?: string): void {
  pickSetShot(shotId, dayId);
  showTab("onset");
}

/** Goes to the first shot left on a day, or on none. */
export function pickSetDay(dayId: string | undefined): void {
  const first = firstOn(project(), dayId);
  session().setOnSet({ onSetDay: dayId ?? "", shotBefore: null, soundOnly: false, takeId: null });
  if (first) session().select("shot", first.id);
  else session().clearSelection();
}

/** Shows the sound recorded on the open day with no shot. */
export function showSound(): void {
  session().setOnSet({ onSetDay: onSetNow(project(), session()).dayId ?? "", soundOnly: true, takeId: null });
}

/* ---------- takes ---------- */

/** Stops the time that is running and gives it to its take. */
const timed: Edit = (p) => {
  const { takeTimer } = session();
  return takeTimer ? setTake(takeTimer.id, { seconds: Math.round((Date.now() - takeTimer.from) / 1000) })(p) : p;
};

/** Applies an edit as one step, after stopping the time. */
function stepTimed(edit: Edit): void {
  applySchedule((p) => edit(timed(p)));
  session().setOnSet({ takeTimer: null });
}

export const startTake = (id: string): void => {
  if (session().takeTimer) stopTake();
  session().setOnSet({ takeTimer: { id, from: Date.now() } });
};

export const stopTake = (): void => stepTimed((p) => p);

/** Adds a take of the shot that is up, or a recording to the day's sound. */
export function newTake(): void {
  const p = project();
  const now = onSetNow(p, session());
  const { found, dayId } = now;
  if (found) stepTimed((current) => addTake(nextTake(current, found, dayId, today()))(current));
  else if (now.sound) {
    // Wild sound belongs with the scene that was last recorded.
    const scene = p.takes?.filter((take) => take.scene && take.dayId === dayId).at(-1)?.scene ?? (p.scenes.length === 1 ? sceneNumber(p, 0) : undefined);
    stepTimed((current) => addTake(nextSound(current, scene, dayId, today()))(current));
  }
  session().setOnSet({ takeId: null });
}

/** The take in hand: the one picked, or the last. */
const takeInHand = () => takesNow(project(), onSetNow(project(), session()), session().takeId).take;

/** Rates the take in hand. The rating it has already is taken off. */
export function rateTake(rating: string): void {
  const take = takeInHand();
  if (take) applySchedule(setTake(take.id, { rating: rating === take.rating ? undefined : rating }));
}

/** Starts timing the take in hand, or stops the time that is running. */
export function timeTake(): void {
  const take = takeInHand();
  if (session().takeTimer) stopTake();
  else if (take) startTake(take.id);
}

export function removeTake(id: string): void {
  if (session().takeTimer?.id === id) session().setOnSet({ takeTimer: null });
  applySchedule(deleteTake(id));
  session().setOnSet({ takeId: null });
}

/* ---------- shots ---------- */

const withStatus = (shotId: string, status: string): Edit => updateShot(shotId, (shot) => (shot.status === status ? shot : { ...shot, status }));

export const setShotStatus = (shotId: string, status: string): void => applySchedule(withStatus(shotId, status));

/** Sets the shot that is up as filmed, and goes to the next one left that day. */
export function filmedAndNext(): void {
  const { found, dayId } = onSetNow(project(), session());
  if (!found) return;
  const next = nextToFilm(project(), found.shot.id, dayId);
  stepTimed(withStatus(found.shot.id, "shot"));
  if (next) pickSetShot(next.id);
}

/** Adds a shot nobody planned after the one that is up, in its scene and setup. */
export function addShotOnSet(): void {
  const { found, dayId } = onSetNow(project(), session());
  if (!found) return;
  const shot = createShot(project());
  applySchedule(addUnplanned(shot, found, dayId));
  pickSetShot(shot.id);
  session().setOnSet({ shotBefore: found.shot.id });
}
