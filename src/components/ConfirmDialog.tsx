import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState } from "react";
import { useSessionStore } from "../stores/sessionStore";

/**
 * Asks before something that cannot be taken back. The button names the
 * action. Escape, a click outside, or Cancel all decline. With a second
 * answer, closing the question leaves things as they are.
 */
export function ConfirmDialog() {
  const request = useSessionStore((s) => s.confirm);
  const setConfirm = useSessionStore((s) => s.setConfirm);
  const [checked, setChecked] = useState<boolean[]>([]);
  useEffect(() => setChecked(request?.options?.map((option) => option.checked) ?? []), [request]);

  return (
    <Dialog.Root open={request !== null} onOpenChange={(open) => !open && setConfirm(null)}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card confirm-dialog" role="alertdialog" aria-describedby="confirm-message">
          <Dialog.Title className="visually-hidden">Confirm</Dialog.Title>
          <p id="confirm-message" className="confirm-message">
            {request?.message}
          </p>
          {request?.options?.map((option, i) => (
            <label key={option.label} className="confirm-option">
              <input type="checkbox" checked={checked[i] ?? option.checked} onChange={(e) => setChecked(request.options!.map((one, k) => (k === i ? e.target.checked : (checked[k] ?? one.checked))))} />
              {option.label}
            </label>
          ))}
          <div className="dialog-buttons">
            {request?.other && (
              <button
                type="button"
                className="dialog-btn dialog-btn-other"
                onClick={() => {
                  request.other?.onPick();
                  setConfirm(null);
                }}
              >
                {request.other.label}
              </button>
            )}
            <button type="button" className="dialog-btn" onClick={() => setConfirm(null)}>
              {request?.other ? "Not now" : "Cancel"}
            </button>
            <button
              type="button"
              className={`dialog-btn ${request?.danger ? "dialog-btn-danger" : "dialog-btn-primary"}`}
              autoFocus
              onClick={() => {
                request?.onYes(checked);
                setConfirm(null);
              }}
            >
              {request?.confirmLabel ?? "OK"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
