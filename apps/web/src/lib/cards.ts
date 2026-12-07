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
  MAX_LABELS,
} from '@whiteboard/core';
import * as Y from 'yjs';

/**
 * A board's cards and child-board placements, read and written through its live document.
 * Each card is its own Y.Map, so two people changing different fields of one card (say, one
 * moves it while the other edits its text) both keep their change.
 */

const cardsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('cards');
const placementsOf = (doc: Y.Doc) => doc.getMap<ItemGeometry>('items');
/** Deleted cards, kept apart from the others so that nothing else on the board sees them. */
const trashOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('trash');

/** A column's measurements, in board units. */
export const STACK = {
  /** Room for the title and the card count. */
  header: 64,
  /** Extra room when the column says which status it is linked to. */
  status: 24,
  pad: 8,
  gap: 8,
  /** Extra room under a card that shows labels or reactions. */
  under: 28,
} as const;

type ColumnCard = Extract<Card, { kind: 'column' }>;

/** Columns and lines stay free; every other card can be stacked in a column. */
export const canStack = (card: Card) => card.kind !== 'column' && card.kind !== 'line';

const bySlot = (a: Card, b: Card) => (a.slot ?? 0) - (b.slot ?? 0);

/** How far down a column its first card goes: below the title, count and any status line. */
export const headerOf = (column: ColumnCard) => STACK.header + (column.statusId ? STACK.status : 0);

/** The cards stacked in a column, top first. */
export function columnMembers(cards: readonly Card[], columnId: string): Card[] {
  return cards.filter((c) => c.columnId === columnId).sort(bySlot);
}

/** Whether anything is shown in the row under a card. */
const hasUnder = (card: Card) => !!(card.labels?.length || card.reactions?.length);

/**
 * Cards as they are shown: those in a column are lined up under its title at its width, and the
 * column is tall enough to hold them. Each follows its column in the list, so it is drawn on top.
 * A card whose column is gone is a free card again.
 */
export function stackColumns(cards: readonly Card[]): Card[] {
  const columns = new Set(cards.filter((c) => c.kind === 'column' && !c.unsorted).map((c) => c.id));
  const stacked = (c: Card) => canStack(c) && !c.unsorted && columns.has(c.columnId ?? '');
  const members = cards.filter(stacked);
  return cards.flatMap((card): Card[] => {
    if (stacked(card)) return [];
    if (card.columnId) return [{ ...card, columnId: null }];
    if (card.kind !== 'column' || card.unsorted) return [card];
    // A collapsed column shows its title only; its cards stay hidden until it is expanded.
    if (card.collapsed) return [{ ...card, height: headerOf(card) }];
    let y = card.y + headerOf(card);
    const inside = columnMembers(members, card.id).map((member) => {
      const shown = { ...member, x: card.x + STACK.pad, y, width: card.width - 2 * STACK.pad };
      y += member.height + STACK.gap + (hasUnder(member) ? STACK.under : 0);
      return shown;
    });
    return [{ ...card, height: Math.max(card.height, y - card.y) }, ...inside];
  });
}

type LineCard = Extract<Card, { kind: 'line' }>;
type Point = { x: number; y: number };
export type LineEnd = 'from' | 'to';

/** Room left between an attached end and the edge of its card, in board units. */
const LINE_GAP = 4;

/** The size of the box of a line that is exactly level or upright: a card's size is never nothing. */
const FLAT = 0.001;

/** Where a line starts and where it ends. */
export function lineEnds(line: LineCard): [start: Point, end: Point] {
  const [left, right] = [line.x, line.x + (line.width > FLAT ? line.width : 0)];
  const [top, bottom] = [line.y, line.y + (line.height > FLAT ? line.height : 0)];
  return [
    { x: line.backward ? right : left, y: line.reversed ? bottom : top },
    { x: line.backward ? left : right, y: line.reversed ? top : bottom },
  ];
}

/** The line redrawn from one point to another. */
function lineBetween(line: LineCard, start: Point, end: Point): LineCard {
  return {
    ...line,
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.max(FLAT, Math.abs(end.x - start.x)),
    height: Math.max(FLAT, Math.abs(end.y - start.y)),
    reversed: start.y > end.y,
    backward: start.x > end.x,
  };
}

const middleOf = (card: Card): Point => ({
  x: card.x + card.width / 2,
  y: card.y + card.height / 2,
});

/** Where the way from a card's middle towards a point leaves the card. */
function edgeTowards(card: Card, towards: Point): Point {
  const middle = middleOf(card);
  const dx = towards.x - middle.x;
  const dy = towards.y - middle.y;
  const reach = Math.min(
    1,
    dx ? (card.width / 2 + LINE_GAP) / Math.abs(dx) : 1,
    dy ? (card.height / 2 + LINE_GAP) / Math.abs(dy) : 1,
  );
  return { x: middle.x + dx * reach, y: middle.y + dy * reach };
}

/** Lines can be attached to any card on the board except another line. */
const canHold = (card: Card) => card.kind !== 'line' && !card.unsorted;

/**
 * Cards as they are shown: each attached end of a line sits on the edge of its card, facing the
 * other end. A free end stays where the line has it. An end whose card is gone is free.
 */
export function attachLines(cards: readonly Card[]): Card[] {
  const holders = new Map(cards.filter(canHold).map((c) => [c.id, c]));
  return cards.map((card) => {
    if (card.kind !== 'line' || card.unsorted || (!card.from && !card.to)) return card;
    const from = holders.get(card.from ?? '');
    const to = holders.get(card.to ?? '');
    const [start, end] = lineEnds(card);
    const line = lineBetween(
      card,
      from ? edgeTowards(from, to ? middleOf(to) : end) : start,
      to ? edgeTowards(to, from ? middleOf(from) : start) : end,
    );
    return { ...line, from: from?.id ?? null, to: to?.id ?? null };
  });
}

/**
 * A line with one end taken to a point: attached to the card drawn on top there, if there is one
 * that the other end is not already on, and free at the point otherwise.
 */
export function moveLineEnd(
  cards: readonly Card[],
  id: string,
  end: LineEnd,
  point: Point,
): LineCard | null {
  const line = cards.find((c) => c.id === id);
  if (line?.kind !== 'line') return null;
  const other = end === 'from' ? line.to : line.from;
  const under = cards.findLast(
    (c) =>
      canHold(c) &&
      point.x >= c.x &&
      point.x <= c.x + c.width &&
      point.y >= c.y &&
      point.y <= c.y + c.height,
  );
  const [start, finish] = lineEnds(line);
  const moved: LineCard = {
    ...lineBetween(line, end === 'from' ? point : start, end === 'to' ? point : finish),
    [end]: under && under.id !== other ? under.id : null,
  };
  const placed = attachLines(cards.map((c) => (c.id === id ? moved : c)));
  return placed.find((c) => c.id === id) as LineCard;
}

/** Cards with some of them moved or resized, as during a drag: attached lines follow. */
export function movedCards(
  cards: readonly Card[],
  shapes: ReadonlyMap<string, Partial<Pick<Card, 'x' | 'y' | 'width' | 'height'>>>,
): Card[] {
  return attachLines(cards.map((c) => ({ ...c, ...shapes.get(c.id) })));
}

/** What a line's place on the board consists of. */
export function linePatch({ x, y, width, height, reversed, backward, from, to }: LineCard) {
  return { x, y, width, height, reversed, backward, from, to };
}

/** Lets go of line ends tied to cards that are leaving, leaving the ends where they are shown. */
function releaseLines(doc: Y.Doc, cards: readonly Card[], leaving: ReadonlySet<string>): void {
  for (const card of cards) {
    if (card.kind !== 'line') continue;
    const goes = (id: string | null | undefined) =>
      !!id && (leaving.has(card.id) || leaving.has(id));
    if (!goes(card.from) && !goes(card.to)) continue;
    patchCard(doc, card.id, {
      ...linePatch(card),
      from: goes(card.from) ? null : card.from,
      to: goes(card.to) ? null : card.to,
    });
  }
}

/** The cards as the document holds them, bottom-most first, before columns and lines are placed. */
function storedCards(doc: Y.Doc): Card[] {
  const cards: Card[] = [];
  for (const entry of cardsOf(doc).values()) {
    const parsed = cardSchema.safeParse(entry.toJSON());
    if (parsed.success) cards.push(parsed.data);
  }
  return cards.sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
}

/**
 * Every card that matches its kind, bottom-most first, as it is shown on the board. Anything else
 * in the document is skipped, not shown broken.
 */
export function readCards(doc: Y.Doc): Card[] {
  return attachLines(stackColumns(storedCards(doc)));
}

/** Adds a card, or replaces every field of an existing one with the same id. */
export function writeCard(doc: Y.Doc, card: Card): void {
  doc.transact(() => {
    const cards = cardsOf(doc);
    let entry = cards.get(card.id);
    if (!entry) {
      // A new card goes above all the others, and says so itself: the order in which a document
      // loads its cards is not the order they were added in.
      const others = storedCards(doc).map((c) => c.z ?? 0);
      entry = new Y.Map();
      cards.set(card.id, entry);
      if (others.length > 0) entry.set('z', Math.max(0, ...others) + 1);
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

/** Every label in use on the board, by name. */
export function boardLabels(cards: readonly Card[]): string[] {
  return [...new Set(cards.flatMap((c) => c.labels ?? []))].sort((a, b) => a.localeCompare(b));
}

/** A label's colour comes from its name alone, so it looks the same wherever it is used. */
export function labelColour(name: string): string {
  let hue = 0;
  for (const letter of name.toLowerCase()) hue = (hue * 31 + letter.codePointAt(0)!) % 360;
  // Dark enough for white words on every hue.
  return `hsl(${hue}, 55%, 32%)`;
}

/** Adds a label to cards, or takes it off them. A card with no room left is left as it is. */
export function setLabel(doc: Y.Doc, ids: Iterable<string>, name: string, on: boolean): void {
  const cards = new Map(storedCards(doc).map((c) => [c.id, c]));
  doc.transact(() => {
    for (const id of ids) {
      const card = cards.get(id);
      if (!card) continue;
      const others = (card.labels ?? []).filter((l) => l !== name);
      if (!on) patchCard(doc, id, { labels: others });
      else if (others.length < MAX_LABELS) patchCard(doc, id, { labels: [...others, name] });
    }
  });
}

/** Reactions gathered by emoji, in the order each emoji first appeared. */
export function reactionGroups(reactions: readonly Reaction[]) {
  const groups = new Map<string, Reaction[]>();
  for (const r of reactions) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r]);
  return [...groups].map(([emoji, people]) => ({ emoji, people }));
}

/**
 * Moves a card to the board's trash; a column takes the cards stacked in it along. Lines that were
 * attached to what goes stay where they were.
 */
export function removeCard(doc: Y.Doc, id: string): void {
  doc.transact(() => {
    const cards = readCards(doc);
    if (!cards.some((c) => c.id === id)) return;
    const gone = new Set([id, ...columnMembers(cards, id).map((c) => c.id)]);
    releaseLines(doc, cards, gone);
    const shown = new Map(cards.map((c) => [c.id, c]));
    const deletedAt = Date.now();
    // As the document holds them now: a line that is itself going has just been cut loose.
    for (const card of storedCards(doc)) {
      if (!gone.has(card.id)) continue;
      const entry = new Y.Map<unknown>();
      // Its own size is kept; its place is the one it was seen at.
      const { x, y } = shown.get(card.id)!;
      const values = { ...card, x, y, deletedAt, withColumn: card.id === id ? undefined : id };
      for (const [key, value] of Object.entries(values)) {
        if (value !== undefined) entry.set(key, value);
      }
      trashOf(doc).set(card.id, entry);
      cardsOf(doc).delete(card.id);
    }
  });
}

export interface TrashedCard {
  card: Card;
  deletedAt: number;
  /** The cards that went with a column, and come back with it. */
  members: Card[];
}

function trashed(doc: Y.Doc) {
  return [...trashOf(doc).values()].flatMap((entry) => {
    const values = entry.toJSON() as { deletedAt?: unknown; withColumn?: unknown };
    const parsed = cardSchema.safeParse(values);
    if (!parsed.success) return [];
    const deletedAt = Number(values.deletedAt) || 0;
    return [{ card: parsed.data, deletedAt, withColumn: values.withColumn }];
  });
}

/** What can be brought back from the trash, the latest first. */
export function readTrash(doc: Y.Doc): TrashedCard[] {
  const all = trashed(doc);
  const here = new Set<unknown>(all.map((t) => t.card.id));
  return all
    .filter((t) => !here.has(t.withColumn))
    .map(({ card, deletedAt }) => ({
      card,
      deletedAt,
      members: all.filter((t) => t.withColumn === card.id).map((t) => t.card),
    }))
    .sort((a, b) => b.deletedAt - a.deletedAt);
}

/**
 * Brings a card back from the trash: to where it was, back in its column if that is still there,
 * or to a given point, where it lands like a card dropped there.
 */
export function restoreCard(doc: Y.Doc, id: string, at?: { x: number; y: number }): void {
  const found = readTrash(doc).find((t) => t.card.id === id);
  if (!found) return;
  doc.transact(() => {
    for (const each of [found.card, ...found.members]) {
      // Without its old place in the pile, it comes back on top.
      const { z: _z, ...back } = each;
      writeCard(doc, back);
      trashOf(doc).delete(each.id);
    }
    if (!at) return;
    patchCard(doc, id, found.card.columnId ? { ...at, columnId: null } : at);
    dropCards(doc, [{ id, ...at }]);
  });
}

/** Deletes everything in the trash for good (undo still brings it back while the board is open). */
export function emptyTrash(doc: Y.Doc): void {
  doc.transact(() => trashOf(doc).clear());
}

/**
 * Cuts the ties of cards that are leaving the canvas, with everything left where it is shown: a
 * card leaves its column, a column lets go of its cards, and lines come off.
 */
export function detach(doc: Y.Doc, ids: Iterable<string>): void {
  const cards = readCards(doc);
  const leaving = new Set(ids);
  doc.transact(() => {
    releaseLines(doc, cards, leaving);
    for (const card of cards) {
      if (card.columnId && (leaving.has(card.id) || leaving.has(card.columnId))) {
        patchCard(doc, card.id, { columnId: null, x: card.x, y: card.y });
      }
    }
  });
}

/** A place in a stack between two neighbours (either may be missing). */
function slotBetween(above: Card | undefined, below: Card | undefined): number {
  if (above && below) return ((above.slot ?? 0) + (below.slot ?? 0)) / 2;
  if (above) return (above.slot ?? 0) + 1;
  if (below) return (below.slot ?? 0) - 1;
  return 0;
}

/**
 * Where a card whose middle is at height `y` would go in a column: its order, and the height of the
 * line that shows the spot. `moving` are cards on their way, which hold no place.
 */
export function stackSpot(
  cards: readonly Card[],
  column: ColumnCard,
  y: number,
  moving: ReadonlySet<string>,
): { slot: number; lineY: number } {
  const others = columnMembers(cards, column.id).filter((c) => !moving.has(c.id));
  const found = others.findIndex((c) => y < c.y + c.height / 2);
  const index = found === -1 ? others.length : found;
  const above = others[index - 1];
  const below = others[index];
  const lineY = below
    ? below.y - STACK.gap / 2
    : above
      ? above.y + above.height + STACK.gap / 2
      : column.y + headerOf(column);
  return { slot: slotBetween(above, below), lineY };
}

/**
 * Puts dragged cards where they were let go, as one change: onto a column's stack when a card's
 * middle is over one, otherwise free on the board. A card dragged together with its column simply
 * stays in it. A dragged line takes its free ends along; attached ends stay on their cards.
 */
export function dropCards(
  doc: Y.Doc,
  dropped: readonly { id: string; x: number; y: number }[],
): void {
  const all = new Set(dropped.map((d) => d.id));
  const waiting = new Set(all);
  const isColumn = new Set(
    storedCards(doc)
      .filter((c) => c.kind === 'column')
      .map((c) => c.id),
  );
  // Columns land first, then the other cards from the top down.
  const order = [...dropped].sort(
    (a, b) => Number(isColumn.has(b.id)) - Number(isColumn.has(a.id)) || a.y - b.y,
  );
  // Worked out before anything moves, so each line is shifted from where it was.
  const lines = movedCards(readCards(doc), new Map(dropped.map(({ id, x, y }) => [id, { x, y }])));
  doc.transact(() => {
    for (const line of lines) {
      if (line.kind === 'line' && all.has(line.id)) patchCard(doc, line.id, linePatch(line));
    }
    for (const { id, x, y } of order) {
      const cards = readCards(doc);
      const card = cards.find((c) => c.id === id);
      if (!card || card.kind === 'line' || (card.columnId && all.has(card.columnId))) continue;
      const middle = { x: x + card.width / 2, y: y + card.height / 2 };
      const column = canStack(card) ? columnAt(cards, middle, id) : null;
      if (column) {
        const { slot } = stackSpot(cards, column, middle.y, waiting);
        patchCard(doc, id, { x, y, columnId: column.id, slot });
      } else {
        patchCard(doc, id, card.columnId ? { x, y, columnId: null } : { x, y });
      }
      waiting.delete(id);
    }
  });
}

/**
 * The ids whose cards may leave their place on the board: not a locked card, nor a column holding
 * one. Ids that are not cards pass.
 */
export function unheld(cards: readonly Card[], ids: Iterable<string>): string[] {
  const held = new Set(cards.filter((c) => c.locked).flatMap((c) => [c.id, c.columnId]));
  return [...ids].filter((id) => !held.has(id));
}

/**
 * Moves cards by hand of a command (align, arrow keys): unlike a drop, they join no column. A
 * stacked card stays where its column has it; attached line ends stay on their cards.
 */
export function shiftCards(
  doc: Y.Doc,
  moves: readonly { id: string; x: number; y: number }[],
): void {
  const cards = readCards(doc);
  const shifted = movedCards(cards, new Map(moves.map(({ id, x, y }) => [id, { x, y }])));
  const moving = new Set(moves.map((m) => m.id));
  doc.transact(() => {
    for (const card of shifted) {
      if (!moving.has(card.id) || card.columnId || card.locked) continue;
      patchCard(doc, card.id, card.kind === 'line' ? linePatch(card) : { x: card.x, y: card.y });
    }
  });
}

/**
 * Draws arrows between cards, each to the next from left to right, attached so that they follow.
 * Cards already joined are not joined twice. Returns the new arrows' ids.
 */
export function connectCards(doc: Y.Doc, ids: Iterable<string>): string[] {
  const cards = readCards(doc);
  const chosen = new Set(ids);
  const row = cards
    .filter((c) => chosen.has(c.id) && canHold(c))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const joined = (a: string, b: string) =>
    cards.some(
      (c) => c.kind === 'line' && ((c.from === a && c.to === b) || (c.from === b && c.to === a)),
    );
  const made: string[] = [];
  doc.transact(() => {
    row.slice(1).forEach((to, i) => {
      const from = row[i]!;
      // A column and a card in it are already one thing.
      if (joined(from.id, to.id) || from.columnId === to.id || to.columnId === from.id) return;
      const id = crypto.randomUUID();
      const start = middleOf(from);
      const blank = { id, kind: 'line' as const, x: 0, y: 0, width: 1, height: 1 };
      writeCard(doc, {
        ...lineBetween({ ...blank, reversed: false, arrow: true }, start, middleOf(to)),
        from: from.id,
        to: to.id,
      });
      made.push(id);
    });
  });
  return made;
}

/**
 * Copies a card and returns the copy's id. A copy of a stacked card goes just below it; a column is
 * copied with its cards; any other copy sits a little aside from the original.
 */
export function duplicateCard(doc: Y.Doc, id: string, offset: number): string | null {
  const cards = storedCards(doc);
  const shown = stackColumns(cards);
  const original = cards.find((c) => c.id === id);
  if (!original) return null;
  const copy = (card: Card, patch: Partial<Card>) => {
    // Without its place in the pile, the copy goes on top like any new card; it is not locked.
    const { z: _z, reactions: _reactions, locked: _locked, ...rest } = card;
    const next = { ...rest, ...patch, id: crypto.randomUUID() } as Card;
    writeCard(doc, next);
    return next.id;
  };
  let made = '';
  doc.transact(() => {
    const line = attachLines(shown).find((c) => c.id === id);
    if (line?.kind === 'line') {
      // The copy is a free line beside the original.
      made = copy(line, { x: line.x + offset, y: line.y + offset, from: null, to: null });
      return;
    }
    const columnId = shown.find((c) => c.id === id)?.columnId;
    if (columnId) {
      const stack = columnMembers(shown, columnId);
      const below = stack[stack.findIndex((c) => c.id === id) + 1];
      made = copy(original, { slot: slotBetween(original, below) });
      return;
    }
    made = copy(original, { x: original.x + offset, y: original.y + offset });
    for (const member of columnMembers(cards, id)) copy(member, { columnId: made });
  });
  return made;
}

/** What a board's own look consists of, shared by everyone on it. It is not part of undo. */
const lookOf = (doc: Y.Doc) => doc.getMap<unknown>('look');

/** Whether the board shows its dot grid: it does until someone turns it off. */
export const readGrid = (doc: Y.Doc) => lookOf(doc).get('grid') !== false;

export const writeGrid = (doc: Y.Doc, shown: boolean) => void lookOf(doc).set('grid', shown);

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
  return new Y.UndoManager([cardsOf(doc), placementsOf(doc), trashOf(doc)], {
    captureTimeout: 500,
  });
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
