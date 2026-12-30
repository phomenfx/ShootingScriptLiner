/** Small helpers every command file uses: the stores, notices, questions and the file picker. */
import { downloadBlob } from "../io/projectFiles";
import { useProjectStore } from "../stores/projectStore";
import { type ConfirmOption, useSessionStore } from "../stores/sessionStore";

export const project = () => useProjectStore.getState().project;

export const session = () => useSessionStore.getState();

export function notify(...messages: string[]): void {
  session().addNotices(messages);
}

/** Gives the browser a file to keep, and says so. */
export function download(blob: Blob, fileName: string): void {
  downloadBlob(blob, fileName);
  session().flashNotice({ text: `Saved ${fileName}`, brief: true });
}

export function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Asks before doing something that cannot be taken back. The button names the
 * action. Resolves false when declined or dismissed.
 */
export function confirm(message: string, confirmLabel: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => {
    const unsubscribe = useSessionStore.subscribe((s) => {
      if (s.confirm === null) {
        unsubscribe();
        resolve(false);
      }
    });
    session().setConfirm({
      message,
      confirmLabel,
      danger,
      onYes: () => {
        unsubscribe();
        resolve(true);
      },
    });
  });
}

/** Asks between two actions. Resolves null when neither was picked. */
export function choose(message: string, yesLabel: string, otherLabel: string): Promise<"yes" | "other" | null> {
  return new Promise((resolve) => {
    const unsubscribe = useSessionStore.subscribe((s) => {
      if (s.confirm === null) {
        unsubscribe();
        resolve(null);
      }
    });
    const pick = (answer: "yes" | "other") => () => {
      unsubscribe();
      resolve(answer);
    };
    session().setConfirm({ message, confirmLabel: yesLabel, onYes: pick("yes"), other: { label: otherLabel, onPick: pick("other") } });
  });
}

/** Like confirm, with a checkbox under the message. Resolves null when declined. */
export const confirmWithOption = async (message: string, confirmLabel: string, option: ConfirmOption): Promise<boolean | null> =>
  (await confirmWithOptions(message, confirmLabel, [option]))?.[0] ?? null;

/** The same with any number of checkboxes. */
export function confirmWithOptions(message: string, confirmLabel: string, options: ConfirmOption[]): Promise<boolean[] | null> {
  return new Promise((resolve) => {
    const unsubscribe = useSessionStore.subscribe((s) => {
      if (s.confirm === null) {
        unsubscribe();
        resolve(null);
      }
    });
    session().setConfirm({
      message,
      confirmLabel,
      options,
      onYes: (checked) => {
        unsubscribe();
        resolve(checked);
      },
    });
  });
}

export const PICTURES = ".jpg,.jpeg,.png,image/jpeg,image/png";

/** Opens the system file picker. Resolves null when nothing was chosen. */
export const pickFile = async (accept: string): Promise<File | null> => (await pickFiles(accept, false))[0] ?? null;

/** The same for several files. */
export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}
