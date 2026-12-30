/* The storyboard full screen, one frame at a time: arrow keys, or a tap on either side. */
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Captions, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as commands from "../commands";
import { findFrame, frameSize, frameText, sceneFrames } from "../model/frames";
import { sceneNumber } from "../model/numbering";
import { useProjectStore } from "../stores/projectStore";
import { useSessionStore } from "../stores/sessionStore";
import { FramePaper, FrameWords } from "./pdf/FramesView";

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 };
/** A sideways swipe this long goes to the next frame. */
const SWIPE_PX = 50;

export function Present() {
  const id = useSessionStore((s) => s.presenting);
  return id ? <Show id={id} /> : null;
}

function Show({ id }: { id: string }) {
  const project = useProjectStore((s) => s.project);
  const setPresenting = useSessionStore((s) => s.setPresenting);
  const [words, setWords] = useState(true);
  const screenRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<number | null>(null);
  const frames = sceneFrames(project);
  const found = findFrame(project, id);
  const at = frames.findIndex((frame) => frame.id === id);
  const size = frameSize(project);

  const go = (to: number) => {
    const next = frames[Math.max(0, Math.min(frames.length - 1, to))];
    if (next) setPresenting(next.id);
  };

  // The whole screen where the browser allows it, else the whole window. Leaving one leaves the other.
  useEffect(() => {
    const screen = screenRef.current;
    let full = false;
    void screen?.requestFullscreen?.().then(
      () => void (full = true),
      () => {}
    );
    const onChange = () => {
      if (full && !document.fullscreenElement) commands.endPresenting();
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  if (!found?.scene) return null;
  const { indicator, location, time } = found.scene.heading;
  const heading = [[indicator, location].filter(Boolean).join(" "), time].filter(Boolean).join(" - ");
  return (
    <Dialog.Root open onOpenChange={(open) => !open && commands.endPresenting()}>
      <Dialog.Portal>
        <Dialog.Content
          ref={screenRef}
          className="present"
          aria-describedby={undefined}
          // Only closes this: the frame last shown stays picked.
          onEscapeKeyDown={(e) => e.stopPropagation()}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            screenRef.current?.focus();
          }}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const onButton = (e.target as Element).tagName === "BUTTON" && (e.key === " " || e.key === "Enter");
            const by = onButton ? undefined : STEPS[e.key];
            if (by) go(at + by);
            else if (e.key === "Home") go(0);
            else if (e.key === "End") go(frames.length - 1);
            else return;
            e.preventDefault();
          }}
        >
          <div className="present-bar">
            <Dialog.Title>
              Scene {sceneNumber(project, found.sceneIndex)}
              {heading && <span>{heading}</span>}
            </Dialog.Title>
            <span className="present-count">
              {at + 1} of {frames.length}
            </span>
            <button type="button" title="Previous frame" aria-label="Previous frame" disabled={at === 0} onClick={() => go(at - 1)}>
              <ChevronLeft size={20} strokeWidth={1.75} />
            </button>
            <button type="button" title="Next frame" aria-label="Next frame" disabled={at === frames.length - 1} onClick={() => go(at + 1)}>
              <ChevronRight size={20} strokeWidth={1.75} />
            </button>
            <button type="button" className={words ? "on" : undefined} aria-pressed={words} title="Show the text" aria-label="Show the text" onClick={() => setWords(!words)}>
              <Captions size={18} strokeWidth={1.75} />
            </button>
            <button type="button" title="Close (Esc)" aria-label="Close" onClick={commands.endPresenting}>
              <X size={20} strokeWidth={1.75} />
            </button>
          </div>
          <div
            className="present-stage"
            onPointerDown={(e) => (swipe.current = e.clientX)}
            onPointerUp={(e) => {
              const from = swipe.current;
              swipe.current = null;
              if (from === null || e.button !== 0) return;
              const moved = e.clientX - from;
              const box = e.currentTarget.getBoundingClientRect();
              if (Math.abs(moved) >= SWIPE_PX) go(at + (moved < 0 ? 1 : -1));
              else go(at + (e.clientX < box.left + box.width / 3 ? -1 : 1));
            }}
          >
            {/* As big as fits: the paper keeps its shape inside. */}
            <div className="present-paper" style={{ "--ratio": size.widthPt / size.heightPt } as React.CSSProperties}>
              <FramePaper project={project} frame={found.frame} />
            </div>
          </div>
          {words && <FrameWords text={frameText(project, found.frame)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
