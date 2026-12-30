/*
 * Import boards: photos, scans or a PDF of storyboards drawn on paper. The boxes
 * on each page are found, set as a grid, or drawn, and every one becomes a
 * frame in Unorganized.
 */
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import * as commands from "../commands";
import { boxesOnPage, readBoardPages, type BoardPage } from "../io/boardPages";
import { gridBoxes, gridOf, MOST_ACROSS, MOST_GAP, USUAL_GRID, type BoardGrid } from "../lib/boardCut";
import { inReadingOrder, type Corner, type Quad } from "../lib/findBoxes";
import { useSessionStore } from "../stores/sessionStore";
import { Step } from "./pdf/SheetViewer";
import { NumberInput, Segmented } from "./properties/parts";

type Mode = "find" | "grid" | "draw";
type Sheet = BoardPage & {
  url: string;
  mode: Mode;
  /** What was found on it. Not yet there while it is being looked at. */
  found?: Quad[];
  boxes: Quad[];
  grid: BoardGrid;
  /** The grid's own corners. */
  area?: Quad;
};

const GRID_FIELDS: { key: keyof BoardGrid; label: string; min: number; max: number; unit?: string }[] = [
  { key: "across", label: "Across", min: 1, max: MOST_ACROSS },
  { key: "down", label: "Down", min: 1, max: MOST_ACROSS },
  { key: "gapAcross", label: "Gap across", min: 0, max: MOST_GAP, unit: "%" },
  { key: "gapDown", label: "Gap down", min: 0, max: MOST_GAP, unit: "%" },
];

const plural = (n: number, word: string, more: string) => `${n} ${n === 1 ? word : more}`;
const close = () => useSessionStore.getState().setBoardFiles(null);

export function BoardImportDialog() {
  const files = useSessionStore((s) => s.boardFiles);
  return (
    <Dialog.Root open={files !== null} onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        {files && <Import files={files} onClose={close} />}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Import({ files, onClose }: { files: File[]; onClose: () => void }) {
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [reading, setReading] = useState(true);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState(-1);
  const [adding, setAdding] = useState(false);
  const sheet = sheets[at];
  const count = sheets.reduce((sum, one) => sum + one.boxes.length, 0);
  const change = (url: string, patch: (one: Sheet) => Partial<Sheet>) => setSheets((all) => all.map((one) => (one.url === url ? { ...one, ...patch(one) } : one)));

  useEffect(() => {
    let gone = false;
    const urls: string[] = [];
    /** One page after another, so the window stays quick. */
    let looking = Promise.resolve();
    const onPage = (page: BoardPage) => {
      if (gone) return;
      const url = URL.createObjectURL(page.blob);
      urls.push(url);
      setSheets((all) => [...all, { ...page, url, mode: "find", boxes: [], grid: USUAL_GRID }]);
      looking = looking.then(async () => {
        const found = gone ? [] : await boxesOnPage(page).catch(() => []);
        if (!gone) change(url, (one) => ({ found, ...(one.mode === "find" ? { boxes: found } : {}) }));
      });
    };
    void readBoardPages(files, onPage, (file) => !gone && useSessionStore.getState().addNotices([`${file.name} could not be read. Use JPG or PNG pictures, or a PDF.`])).then(() => !gone && setReading(false));
    return () => {
      gone = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);
  // Nothing could be read, which the notice says.
  useEffect(() => {
    if (!reading && sheets.length === 0) onClose();
  }, [reading, sheets.length, onClose]);

  const setMode = (mode: Mode) => {
    setPicked(-1);
    if (!sheet) return;
    change(sheet.url, (one) => {
      if (mode === "find") return { mode, boxes: one.found ?? [] };
      if (mode === "draw") return { mode };
      // It starts from the boxes there are, or it is left as it was.
      const start = one.area ? { area: one.area, grid: one.grid } : gridOf(one.boxes) ?? { area: inset(one), grid: one.grid };
      return { mode, ...start, boxes: gridBoxes(start.area, start.grid) };
    });
  };
  const setGrid = (key: keyof BoardGrid, value: number | undefined) =>
    sheet && value !== undefined && change(sheet.url, ({ grid, area }) => ({ grid: { ...grid, [key]: value }, boxes: gridBoxes(area!, { ...grid, [key]: value }) }));
  const remove = () => {
    if (sheet && picked >= 0) change(sheet.url, ({ boxes }) => ({ boxes: boxes.filter((_, i) => i !== picked) }));
    setPicked(-1);
  };
  const add = async () => {
    setAdding(true);
    if (await commands.addBoards(sheets)) onClose();
    else setAdding(false);
  };

  let hint = "Reading the pages…";
  if (sheet?.mode === "grid") hint = "Set how many boxes there are and the gaps. Drag the four corners to fit the page.";
  else if (sheet?.mode === "draw") hint = "Drag a box around a drawing.";
  else if (sheet && !sheet.found) hint = "Looking for the drawings…";
  else if (sheet) hint = sheet.boxes.length > 0 ? `${plural(sheet.boxes.length, "drawing", "drawings")} found. Click a box to fix its corners.` : "No boxes found. Try Grid, or draw a box around each one.";

  return (
    <Dialog.Content
      className="dialog-card board-import"
      aria-describedby="board-import-hint"
      onInteractOutside={(e) => e.preventDefault()}
      onEscapeKeyDown={(e) => {
        if (picked < 0) return;
        e.preventDefault();
        setPicked(-1);
      }}
      onKeyDown={(e) => {
        if ((e.key !== "Delete" && e.key !== "Backspace") || picked < 0 || (e.target as Element).closest("input")) return;
        e.preventDefault();
        remove();
      }}
    >
      <div className="board-import-head">
        <Dialog.Title className="import-title">Import boards</Dialog.Title>
        <span className="board-import-name">{sheet?.name}</span>
        {sheets.length > 1 && (
          <Step
            what="page"
            at={at}
            count={sheets.length}
            onStep={(by) => {
              setPicked(-1);
              setAt(at + by);
            }}
          />
        )}
      </div>
      <div className="board-import-tools">
        <Segmented
          label="How the boxes are set"
          value={sheet?.mode ?? "find"}
          options={[
            { value: "find", label: "Find boxes", title: "Finds the boxes drawn on the page" },
            { value: "grid", label: "Grid", title: "Even rows of boxes, for a printed sheet" },
            { value: "draw", label: "Draw a box", title: "Adds boxes to those there are" },
          ]}
          onChange={setMode}
        />
        {sheet?.mode === "grid" &&
          GRID_FIELDS.map(({ key, label, min, max, unit }) => (
            <label key={key} className="board-grid-field">
              {label}
              <NumberInput label={label} min={min} max={max} unit={unit} value={sheet.grid[key]} onChange={(value) => setGrid(key, value)} />
            </label>
          ))}
      </div>
      <div className="board-import-page">
        {sheet && <PageBoxes key={sheet.url} sheet={sheet} picked={picked} onPick={setPicked} onChange={(patch) => change(sheet.url, patch)} />}
      </div>
      <div className="dialog-buttons board-import-foot">
        <p id="board-import-hint">{hint}</p>
        <button type="button" className="dialog-btn" disabled={picked < 0} onClick={remove}>
          Remove box
        </button>
        <button type="button" className="dialog-btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="dialog-btn dialog-btn-primary" disabled={count === 0 || adding || reading || sheets.some((one) => !one.found)} onClick={() => void add()}>
          {adding ? "Adding…" : `Add ${plural(count, "frame", "frames")}`}
        </button>
      </div>
    </Dialog.Content>
  );
}

/** Most of the page: where a grid starts when there is nothing to go by. */
const inset = ({ widthPx: w, heightPx: h }: BoardPage): Quad => [
  [w * 0.08, h * 0.08],
  [w * 0.92, h * 0.08],
  [w * 0.92, h * 0.92],
  [w * 0.08, h * 0.92],
];

const rectangle = ([x0, y0]: Corner, [x1, y1]: Corner): Quad => {
  const [left, right, top, bottom] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1)];
  return [[left, top], [right, top], [right, bottom], [left, bottom]];
};

const points = (quad: Quad): string => quad.map((p) => p.join()).join(" ");

type Drag = { corner: number } | { box: number; from: Corner; quad: Quad } | { drawFrom: Corner };

/** A page with its boxes over it. Corners are dragged, a box is moved, and in "draw" new ones are drawn. */
function PageBoxes({ sheet, picked, onPick, onChange }: { sheet: Sheet; picked: number; onPick: (index: number) => void; onChange: (patch: (one: Sheet) => Partial<Sheet>) => void }) {
  const { widthPx: w, heightPx: h, boxes, mode, area } = sheet;
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [drawing, setDrawing] = useState<Quad | null>(null);
  /** The size of handles and numbers, in pixels of the page. */
  const [unit, setUnit] = useState(1);
  useEffect(() => {
    const el = svg.current!;
    const measure = () => setUnit(1 / Math.max(0.01, Math.min(el.clientWidth / w, el.clientHeight / h)));
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [w, h]);

  const place = (e: PointerEvent): Corner => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [Math.max(0, Math.min(w, p.x)), Math.max(0, Math.min(h, p.y))];
  };
  const moved = (e: PointerEvent) => {
    const now = drag.current;
    if (!now) return;
    const p = place(e);
    if ("drawFrom" in now) return setDrawing(rectangle(now.drawFrom, p));
    if ("corner" in now) {
      const put = (quad: Quad) => quad.map((one, i) => (i === now.corner ? p : one)) as Quad;
      return onChange((one) => (mode === "grid" ? { area: put(one.area!), boxes: gridBoxes(put(one.area!), one.grid) } : { boxes: one.boxes.map((box, i) => (i === picked ? put(box) : box)) }));
    }
    const [xs, ys] = [now.quad.map((one) => one[0]), now.quad.map((one) => one[1])];
    const dx = Math.max(-Math.min(...xs), Math.min(w - Math.max(...xs), p[0] - now.from[0]));
    const dy = Math.max(-Math.min(...ys), Math.min(h - Math.max(...ys), p[1] - now.from[1]));
    onChange((one) => ({ boxes: one.boxes.map((box, i) => (i === now.box ? (now.quad.map(([x, y]) => [x + dx, y + dy]) as Quad) : box)) }));
  };
  const done = () => {
    drag.current = null;
    if (!drawing) return;
    setDrawing(null);
    if (drawing[1][0] - drawing[0][0] < 12 * unit || drawing[2][1] - drawing[1][1] < 12 * unit) return;
    onChange((one) => ({ boxes: inReadingOrder([...one.boxes, drawing]) }));
    onPick(-1);
  };

  const handles = mode === "grid" ? area : boxes[picked];
  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${w} ${h}`}
      className={mode === "draw" ? "is-drawing" : undefined}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        svg.current!.setPointerCapture(e.pointerId);
        const { corner, box } = (e.target as SVGElement).dataset;
        if (corner !== undefined) drag.current = { corner: Number(corner) };
        else if (box !== undefined) {
          onPick(Number(box));
          // In a grid the boxes stay in their rows.
          if (mode !== "grid") drag.current = { box: Number(box), from: place(e), quad: boxes[Number(box)]! };
        } else {
          onPick(-1);
          if (mode === "draw") drag.current = { drawFrom: place(e) };
        }
      }}
      onPointerMove={moved}
      onPointerUp={done}
      onPointerCancel={() => {
        drag.current = null;
        setDrawing(null);
      }}
    >
      <image href={sheet.url} width={w} height={h} />
      {boxes.map((box, i) => (
        <g key={i}>
          <polygon className={i === picked ? "board-box on" : "board-box"} data-box={i} points={points(box)} />
          <rect className="board-number" x={box[0][0]} y={box[0][1]} width={(String(i + 1).length * 8 + 10) * unit} height={19 * unit} />
          <text className="board-number" x={box[0][0] + 5 * unit} y={box[0][1] + 14 * unit} fontSize={13 * unit}>
            {i + 1}
          </text>
        </g>
      ))}
      {mode === "grid" && area && <polygon className="board-area" points={points(area)} />}
      {drawing && <polygon className="board-box on" points={points(drawing)} />}
      {handles?.map(([x, y], i) => (
        <circle key={i} className="board-corner" data-corner={i} cx={x} cy={y} r={7 * unit} />
      ))}
    </svg>
  );
}
