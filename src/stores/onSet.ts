/* What the On set tab is on: a day, and one of its shots or the sound recorded with no shot. */
import { findShot, type FoundShot } from "../model/edits";
import { placeOf } from "../model/schedule";
import { findSetup, shotsOf } from "../model/setups";
import { firstOn, firstToFilm, looseTakes, openDay, takesOf } from "../model/takes";
import type { Project, Shot, Take } from "../model/types";
import { useSessionStore } from "./sessionStore";

type Session = ReturnType<typeof useSessionStore.getState>;

/** `dayId` is missing for what is on no day. */
export type OnSetNow = { dayId?: string; found: FoundShot | null; sound: boolean };

/** The shot that is selected, or the first of a selected setup that is still to film. */
function pickedShot(project: Project, selection: Session["selection"]): Shot | undefined {
  const id = selection?.ids[0];
  if (selection?.kind === "shot") return findShot(project, id)?.shot;
  const setup = selection?.kind === "setup" ? findSetup(project, id) : null;
  return setup ? firstToFilm(shotsOf(setup.scene, setup.setup.id)) : undefined;
}

export function onSetNow(project: Project, { selection, onSetDay, soundOnly }: Pick<Session, "selection" | "onSetDay" | "soundOnly">): OnSetNow {
  const picked = soundOnly ? undefined : pickedShot(project, selection);
  if (picked) return { dayId: placeOf(project, picked.id)?.day.id, found: findShot(project, picked.id), sound: false };
  // "" is a choice too: what is on no day.
  const chosen = onSetDay === "" || project.days?.some((day) => day.id === onSetDay);
  const dayId = chosen ? onSetDay || undefined : openDay(project);
  return { dayId, found: soundOnly ? null : findShot(project, firstOn(project, dayId)?.id), sound: soundOnly };
}

/** The takes listed, and the one in hand: the one picked, or the last. */
export function takesNow(project: Project, { dayId, found, sound }: OnSetNow, takeId: string | null): { takes: Take[]; take?: Take } {
  const takes = sound ? looseTakes(project, dayId) : found ? takesOf(project, found.shot.id) : [];
  return { takes, take: takes.find((one) => one.id === takeId) ?? takes.at(-1) };
}
