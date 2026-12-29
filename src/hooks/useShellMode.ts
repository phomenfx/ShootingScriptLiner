/** How the window is laid out, by its size and the tab that is open. */
import { useEffect, useState } from "react";
import { shellMode, type ShellMode } from "../lib/panelLayout";
import { isOnSet, useSessionStore } from "../stores/sessionStore";

type Size = { width: number; height: number };

const windowSize = (): Size => (typeof window === "undefined" ? { width: 1400, height: 900 } : { width: window.innerWidth, height: window.innerHeight });

export function useShellMode(): Size & { mode: ShellMode } {
  const [size, setSize] = useState(windowSize);
  useEffect(() => {
    const onResize = () => setSize(windowSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // The upright layout is on trial on the On set tab. The others get it by passing the height too.
  const onSet = useSessionStore(isOnSet);
  return { ...size, mode: shellMode(size.width, onSet ? size.height : undefined) };
}
