/* The takes of the shot that is up, or the day's sound with no shot, as a table to type in. */
import { Star } from "lucide-react";
import { useEffect } from "react";
import * as commands from "../../commands";
import { ratingsOf, setTake } from "../../model/takes";
import { takeColumns } from "../../model/takeTable";
import type { Project, Take } from "../../model/types";
import { useSessionStore } from "../../stores/sessionStore";
import { openContextMenu, openMenuAt, type ContextMenuItem } from "../ContextMenu";
import { GridCell, useColumnWidths } from "../scenes/GridParts";
import { useGridCells } from "../scenes/useGridCells";

const ratingItems = (project: Project, take: Take): ContextMenuItem[] => [
  ...ratingsOf(project).map(({ value, label }) => ({ label, checked: take.rating === value, onSelect: () => commands.applySchedule(setTake(take.id, { rating: value })) })),
  "separator",
  { label: "Not rated", checked: !take.rating, onSelect: () => commands.applySchedule(setTake(take.id, { rating: undefined })) },
];

export function TakeTable({ project, takes, take: inHand, sound }: { project: Project; takes: Take[]; take?: Take; sound: boolean }) {
  const { widthOf, handle } = useColumnWidths((id) => `takes:${id}`);
  const columns = takeColumns(project, sound);
  const takeOf = (id: string) => takes.find((take) => take.id === id);
  const rowIds = takes.map((take) => take.id);

  const { activate, startEdit, gridRef, gridProps, cellProps } = useGridCells<Take>({
    project,
    rowIds,
    columns,
    // A take has no scene of its own here, and its cells don't ask for one.
    find: (now, id) => {
      const row = now.takes?.find((take) => take.id === id);
      return row && { scene: undefined!, row };
    },
    select: (takeId) => useSessionStore.getState().setOnSet({ takeId }),
    step: commands.applySchedule,
    openMenu: ({ rowId, columnId }, x, y) => {
      const row = columnId === "rating" ? takeOf(rowId) : undefined;
      if (row) openMenuAt(x, y, ratingItems(project, row));
      return !!row;
    },
  });

  // The take in hand comes into view, such as one just added.
  useEffect(() => {
    if (inHand) gridRef.current?.querySelector(`[data-cell^="${inHand.id}:"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [inHand?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="shot-table take-table">
      <div className="shot-table-scroll" aria-label={sound ? "Sound with no shot" : "Takes"} {...gridProps}>
        <table style={{ width: `${columns.reduce((n, c) => n + widthOf(c), 0)}rem` }}>
          <colgroup>
            {columns.map((c) => (
              <col key={c.id} style={{ width: `${widthOf(c)}rem` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={c.id} scope="col" className={i === 0 ? "pin th-plain" : "th-plain"}>
                  {c.label}
                  {handle(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {takes.map((take) => (
              <tr key={take.id} className={take.id === inHand?.id ? "table-shot selected" : "table-shot"}>
                {columns.map((column, i) => {
                  const cell = { rowId: take.id, columnId: column.id };
                  return (
                    <GridCell
                      key={column.id}
                      id={`${take.id}:${column.id}`}
                      column={column}
                      value={column.read(project, undefined!, take)}
                      pinned={i === 0}
                      {...cellProps(cell)}
                      onClick={() => activate(cell)}
                      onDoubleClick={() => startEdit(cell)}
                      onContextMenu={(e) => {
                        activate(cell);
                        openContextMenu(e, [{ heading: "Rating" }, ...ratingItems(project, take), "separator", { label: sound ? "Delete recording" : "Delete take", danger: true, onSelect: () => commands.removeTake(take.id) }]);
                      }}
                    >
                      {column.id === "rating" && take.rating === "best" ? (
                        <span className="table-choice priority-must">
                          <Star size={12} strokeWidth={2} /> Best
                        </span>
                      ) : undefined}
                    </GridCell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
