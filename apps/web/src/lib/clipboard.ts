import { cardSchema, type Card } from '@whiteboard/core';
import { z } from 'zod';
import type * as Y from 'yjs';

import { columnMembers, dropCards, writeCard } from './cards';
import { readStored, writeStored } from './storage';

/** The kind of clipboard data that holds copied cards. */
export const CARDS_TYPE = 'application/x-whiteboard-cards';
/** The cards copied last are also kept here, for the menu, which cannot read the clipboard. */
const STORED = 'wb.clipboard';
const GRID = 8;

const clipSchema = z.object({ projectId: z.string(), cards: z.array(cardSchema).min(1).max(500) });
export type Clip = z.infer<typeof clipSchema>;

/**
 * The chosen cards as they go on the clipboard, in the order they are drawn: a column takes its
 * cards, and a card or a line end loses its tie to anything that is not coming.
 */
export function copyCards(cards: readonly Card[], ids: Iterable<string>): Card[] {
  const chosen = new Set(ids);
  for (const id of [...chosen]) {
    for (const member of columnMembers(cards, id)) chosen.add(member.id);
  }
  const kept = (id: string | null | undefined) => (id && chosen.has(id) ? id : null);
  return cards
    .filter((c) => chosen.has(c.id))
    .map((c) => ({
      ...c,
      ...(c.columnId && { columnId: kept(c.columnId) }),
      ...(c.kind === 'line' && { from: kept(c.from), to: kept(c.to) }),
    }));
}

/** The copied cards' words, for pasting into another program. */
export function clipText(cards: readonly Card[]): string {
  return cards
    .map((c) => {
      if (c.kind === 'note' || c.kind === 'heading') return c.text;
      if (c.kind === 'link') return c.url;
      if (c.kind === 'swatch') return c.color;
      if (c.kind === 'todo') return [c.title, ...c.items.map((i) => i.text)].join('\n');
      if (c.kind === 'column' || c.kind === 'document') return c.title;
      if (c.kind === 'image' || c.kind === 'file') return c.name;
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

/** Copied cards read back from clipboard data, or null when it is not that. */
export function parseClip(raw: string | null): Clip | null {
  if (!raw) return null;
  try {
    return clipSchema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}

export const rememberClip = (clip: Clip) => writeStored(STORED, JSON.stringify(clip));
export const recallClip = () => parseClip(readStored(STORED));

/**
 * Adds copied cards to a board, as new cards centred on a point. In another project, pictures,
 * files and tasks stay behind (they belong to their own), and so do a column's status link.
 * Returns the new ids and how many cards were left out.
 */
export function pasteCards(
  doc: Y.Doc,
  clip: Clip,
  projectId: string,
  centre: { x: number; y: number },
): { ids: string[]; left: number } {
  const here = clip.projectId === projectId;
  const cards = clip.cards.filter(
    (c) => here || (c.kind !== 'image' && c.kind !== 'file' && c.kind !== 'task'),
  );
  const left = clip.cards.length - cards.length;
  if (cards.length === 0) return { ids: [], left };

  const ids = new Map(cards.map((c) => [c.id, crypto.randomUUID()]));
  const renamed = (id: string | null | undefined) => (id ? (ids.get(id) ?? null) : null);
  const middle = (from: number[], to: number[]) => (Math.min(...from) + Math.max(...to)) / 2;
  const shift = (by: number) => Math.round(by / GRID) * GRID;
  const dx = shift(
    centre.x -
      middle(
        cards.map((c) => c.x),
        cards.map((c) => c.x + c.width),
      ),
  );
  const dy = shift(
    centre.y -
      middle(
        cards.map((c) => c.y),
        cards.map((c) => c.y + c.height),
      ),
  );

  doc.transact(() => {
    for (const card of cards) {
      const { z: _z, reactions: _reactions, unsorted: _unsorted, locked: _locked, ...rest } = card;
      const next = {
        ...rest,
        id: ids.get(card.id)!,
        x: card.x + dx,
        y: card.y + dy,
        ...(card.columnId && { columnId: renamed(card.columnId) }),
        ...(card.kind === 'line' && { from: renamed(card.from), to: renamed(card.to) }),
        ...(card.kind === 'column' && !here && { statusId: null }),
      } as Card;
      writeCard(doc, next);
    }
    // A single card pasted over a column joins it, like one dropped there.
    const [only] = cards;
    if (cards.length === 1 && only) {
      dropCards(doc, [{ id: ids.get(only.id)!, x: only.x + dx, y: only.y + dy }]);
    }
  });
  return { ids: [...ids.values()], left };
}
