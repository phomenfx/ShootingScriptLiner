/*
 * The system's color picker. Dragging in it sends far more colors than can be
 * drawn, so only the newest one counts, once per screen refresh and when it closes.
 */
import { useEffect, useLayoutEffect, useRef, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> & { value: string; onChange: (color: string) => void };

export function ColorInput({ value, onChange, ...rest }: Props) {
  const input = useRef<HTMLInputElement>(null);
  /** The newest color, waiting for the next refresh, and what it is for. */
  const waiting = useRef<{ color: string; send: (color: string) => void } | null>(null);
  // Setting an older color while one is waiting would pull the open picker back.
  useLayoutEffect(() => {
    if (input.current && !waiting.current && input.current.value !== value.toLowerCase()) input.current.value = value;
  }, [value]);
  const send = () => {
    const now = waiting.current;
    waiting.current = null;
    now?.send(now.color);
  };
  // The browser says "change" when the picker closes; React only passes on "input".
  useEffect(() => {
    const el = input.current;
    el?.addEventListener("change", send);
    return () => el?.removeEventListener("change", send);
  }, []);
  const pick = (color: string) => {
    const first = !waiting.current;
    waiting.current = { color, send: onChange };
    if (first) requestAnimationFrame(send);
  };
  return <input {...rest} ref={input} type="color" defaultValue={value} onChange={(e) => pick(e.target.value)} />;
}
