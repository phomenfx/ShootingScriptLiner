/* Asked before the first floor plan of a project is drawn: is it to scale? Later plans follow the answer. */
import * as Dialog from "@radix-ui/react-dialog";
import { useSessionStore } from "../stores/sessionStore";

const CHOICES = [
  { unit: "ft", name: "Feet", hint: "1 foot is a quarter inch on the page." },
  { unit: "m", name: "Meters", hint: "1 meter is half an inch on the page." },
  { unit: null, name: "Sketch", hint: "No sizes. A scale can be set later." },
] as const;

export function ScaleDialog() {
  const answer = useSessionStore((s) => s.scaleQuestion);
  const close = () => useSessionStore.getState().askScale(null);
  return (
    <Dialog.Root open={answer !== null} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-card scale-dialog" aria-describedby="scale-message">
          <Dialog.Title className="scale-title">How do you want to draw floor plans?</Dialog.Title>
          <p id="scale-message" className="scale-note">
            To scale, rooms and furniture come in at real sizes and you can type lengths. New plans in this project start the same way, and each can be changed in its setup.
          </p>
          <div className="scale-choices">
            {CHOICES.map(({ unit, name, hint }) => (
              <button
                key={name}
                type="button"
                className="scale-choice"
                onClick={() => {
                  close();
                  answer?.(unit);
                }}
              >
                <strong>{name}</strong>
                <span>{hint}</span>
              </button>
            ))}
          </div>
          <div className="dialog-buttons">
            <button type="button" className="dialog-btn" onClick={close}>
              Cancel
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
