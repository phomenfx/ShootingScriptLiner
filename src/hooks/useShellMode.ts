/** How the window is laid out, by its size. */
import { useEffect, useState } from "react";
import { shellMode, type ShellMode } from "../lib/panelLayout";

type Size = { width: number; height: number };

const windowSize = (): Size => (typeof window === "undefined" ? { width: 1400, height: 900 } : { width: window.innerWidth, height: window.innerHeight });

export function useShellMode(): Size & { mode: ShellMode } {
  const [size, setSize] = useState(windowSize);
  useEffect(() => {
    const onResize = () => setSize(windowSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return { ...size, mode: shellMode(size.width, size.height) };
}
