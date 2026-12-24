/*
 * Keeps your place in the shot list when switching between List and Table.
 * Leaving a view remembers the shot you were on; the other view opens with
 * that shot at the same height.
 */

/** A row on screen: its shot or scene, and where it sits below the top of the visible rows (px). */
export type PlacedRow = { id: string; sceneId?: string; top: number; bottom: number };

export type Place = {
  id: string;
  /** The scene the row was under, for when the other view has that scene folded. */
  sceneId?: string;
  /** How far below the top of the visible rows it was. */
  offset: number;
  /** What was selected then; a different selection later wins. */
  selectedId?: string;
};

/** The row to come back to: the selected one when it is in view, else the first one fully in view. */
export function placeOf(rows: PlacedRow[], height: number, selectedId?: string): Place | null {
  const inView = rows.filter((r) => r.top >= -1 && r.bottom <= height + 1);
  const row = inView.find((r) => r.id === selectedId) ?? inView[0] ?? rows.find((r) => r.bottom > 0 && r.top < height);
  return row ? { id: row.id, sceneId: row.sceneId, offset: Math.max(0, row.top), selectedId } : null;
}

/** How far to scroll a freshly opened view so it shows that place. */
export function scrollFor(place: Place | null, rows: PlacedRow[], height: number, selectedId?: string): number {
  const find = (id?: string) => (id ? rows.find((r) => r.id === id) : undefined);
  const moved = selectedId && selectedId !== place?.selectedId ? find(selectedId) : undefined;
  const row = moved ?? find(place?.id) ?? find(place?.sceneId);
  if (!row) return 0;
  const size = row.bottom - row.top;
  const offset = moved || !place ? height / 3 : place.offset;
  // The other view may be shorter: the row stays fully in view.
  return row.top - Math.max(0, Math.min(offset, height - size));
}
