import {
  cardSchema,
  HEX_COLOUR,
  itemGeometrySchema,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  MAX_TODO_ITEMS,
  type Card,
  type ItemGeometry,
  type Reaction,
  type TodoItem,
} from '@whiteboard/core';
import * as Y from 'yjs';

/**
 * A board's cards and child-board placements, read and written through its live document.
 * Each card is its own Y.Map, so two people changing different fields of one card (say, one
 * moves it while the other edits its text) both keep their change.
 */

const cardsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('cards');
const placementsOf = (doc: Y.Doc) => doc.getMap<ItemGeometry>('items');

/**
 * Every card that matches its kind, bottom-most first. Anything else in the document is skipped,
 * not shown broken.
 */
export function readCards(doc: Y.Doc): Card[] {
  const cards: Card[] = [];
  for (const entry of cardsOf(doc).values()) {
    const parsed = cardSchema.safeParse(entry.toJSON());
    if (parsed.success) cards.push(parsed.data);
  }
  return cards.sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
}

/** Adds a card, or replaces every field of an existing one with the same id. */
export function writeCard(doc: Y.Doc, card: Card): void {
  doc.transact(() => {
    const cards = cardsOf(doc);
    let entry = cards.get(card.id);
    if (!entry) {
      // A new card goes on top, also when others have been brought to the front.
      const top = Math.max(0, ...readCards(doc).map((c) => c.z ?? 0));
      entry = new Y.Map();
      cards.set(card.id, entry);
      if (top > 0) entry.set('z', top);
    }
    for (const [key, value] of Object.entries(card)) entry.set(key, value);
  });
}

/** Changes some fields of a card (a move or a resize sends only the new place). */
export function patchCard(doc: Y.Doc, id: string, patch: Partial<Card>): void {
  doc.transact(() => {
    const entry = cardsOf(doc).get(id);
    if (!entry) return;
    for (const [key, value] of Object.entries(patch)) entry.set(key, value);
  });
}

/** Puts a card above, or below, every other card on the board. */
export function orderCard(doc: Y.Doc, id: string, to: 'front' | 'back'): void {
  const others = readCards(doc)
    .filter((c) => c.id !== id)
    .map((c) => c.z ?? 0);
  patchCard(doc, id, {
    z: to === 'front' ? Math.max(0, ...others) + 1 : Math.min(0, ...others) - 1,
  });
}

/** Adds a person's reaction to a card, or takes it back if it is already there. */
export function toggleReaction(doc: Y.Doc, id: string, reaction: Reaction): void {
  const card = readCards(doc).find((c) => c.id === id);
  if (!card) return;
  const all = card.reactions ?? [];
  const rest = all.filter((r) => r.userId !== reaction.userId || r.emoji !== reaction.emoji);
  patchCard(doc, id, { reactions: rest.length < all.length ? rest : [...all, reaction] });
}

/** Reactions gathered by emoji, in the order each emoji first appeared. */
export function reactionGroups(reactions: readonly Reaction[]) {
  const groups = new Map<string, Reaction[]>();
  for (const r of reactions) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r]);
  return [...groups].map(([emoji, people]) => ({ emoji, people }));
}

export function removeCard(doc: Y.Doc, id: string): void {
  doc.transact(() => cardsOf(doc).delete(id));
}

/** Where a child board sits on this board, as the document holds it (null if not there yet). */
export function readPlacement(doc: Y.Doc, placementId: string): ItemGeometry | null {
  const parsed = itemGeometrySchema.safeParse(placementsOf(doc).get(placementId));
  return parsed.success ? parsed.data : null;
}

export function writePlacement(doc: Y.Doc, placementId: string, geometry: ItemGeometry): void {
  doc.transact(() => placementsOf(doc).set(placementId, geometry));
}

/**
 * Undo and redo for this person's own changes to the board: cards and child-board placements.
 * Changes from other people are not undone, and each burst of typing is one step.
 */
export function createUndoManager(doc: Y.Doc): Y.UndoManager {
  return new Y.UndoManager([cardsOf(doc), placementsOf(doc)], { captureTimeout: 500 });
}

/** The field a card's text box edits: a note's text or a column's title. */
export function editField(card: Card, value: string): Partial<Card> | null {
  if (card.kind === 'note') return { text: value };
  if (card.kind === 'heading') return { text: value };
  if (card.kind === 'column') return { title: value };
  if (card.kind === 'swatch') {
    const color = value.trim().toLowerCase();
    return HEX_COLOUR.test(color) ? { color } : null;
  }
  return null;
}

/** How many columns a table has: its longest row (rows may differ; a short row reads as empty). */
export function tableColumns(cells: readonly string[][]): number {
  return Math.max(1, ...cells.map((row) => row.length));
}

/** The same table with every row padded to `columns` cells (short rows read as empty). */
function padRows(cells: readonly string[][], columns: number): string[][] {
  return cells.map((r) => Array.from({ length: columns }, (_, c) => r[c] ?? ''));
}

/** The table with one cell changed, every row padded to the same width. */
export function setTableCell(
  cells: readonly string[][],
  row: number,
  column: number,
  value: string,
): string[][] {
  const next = padRows(cells, tableColumns(cells));
  next[row]![column] = value;
  return next;
}

/** The table with an empty row added at the bottom, or null when it is full. */
export function addTableRow(cells: readonly string[][]): string[][] | null {
  if (cells.length >= MAX_TABLE_ROWS) return null;
  const columns = tableColumns(cells);
  return [...padRows(cells, columns), Array.from({ length: columns }, () => '')];
}

/** The table with an empty column added on the right, or null when it is full. */
export function addTableColumn(cells: readonly string[][]): string[][] | null {
  const columns = tableColumns(cells);
  if (columns >= MAX_TABLE_COLUMNS) return null;
  return padRows(cells, columns).map((r) => [...r, '']);
}

/** The list with an empty item added after `index`, or null when it is full. */
export function addTodoItem(items: readonly TodoItem[], index: number): TodoItem[] | null {
  if (items.length >= MAX_TODO_ITEMS) return null;
  return items.toSpliced(index + 1, 0, { text: '', done: false });
}

/** The height a to-do card needs to show its title and items, in board units (on the grid). */
export function todoHeight(title: string, items: number): number {
  return Math.ceil((24 + (title ? 28 : 0) + Math.max(1, items) * 28) / 8) * 8;
}

/**
 * The column a point (for example, the middle of a dropped card) is over, if any. The column
 * drawn on top wins. `exclude` is the card being dropped, so it never counts as its own column.
 */
export function columnAt(
  cards: readonly Card[],
  point: { x: number; y: number },
  exclude?: string,
): Extract<Card, { kind: 'column' }> | null {
  let found: Extract<Card, { kind: 'column' }> | null = null;
  for (const card of cards) {
    if (card.kind !== 'column' || card.id === exclude) continue;
    const inside =
      point.x >= card.x &&
      point.x <= card.x + card.width &&
      point.y >= card.y &&
      point.y <= card.y + card.height;
    if (inside) found = card; // later cards are drawn on top
  }
  return found;
}
