import { cardSchema, type Card } from '@whiteboard/core';
import * as Y from 'yjs';

import type { ChangeBoard } from '../realtime/collab';

const cardsOf = (doc: Y.Doc) => doc.getMap<Y.Map<unknown>>('cards');

/**
 * Moves a card from one board's live document into another's Unsorted inbox, keeping its id. The
 * card is written to the destination first and removed from the source only after that, so a
 * failure in between leaves a copy on both boards rather than losing it. False if the source has
 * no such card.
 */
export async function moveCardToInbox(
  changeBoard: ChangeBoard,
  from: string,
  to: string,
  cardId: string,
): Promise<boolean> {
  let found: Card | null = null;
  await changeBoard(from, (doc) => {
    const parsed = cardSchema.safeParse(cardsOf(doc).get(cardId)?.toJSON());
    if (parsed.success) found = parsed.data;
  });
  if (!found) return false;
  // Its place in the old board's pile, or in one of its columns, means nothing on the new one.
  const { z: _z, columnId: _column, slot: _slot, ...card } = found as Card;
  await changeBoard(to, (doc) => {
    const entry = new Y.Map<unknown>();
    cardsOf(doc).set(cardId, entry);
    const loose = card.kind === 'line' ? { ...card, from: null, to: null } : card;
    for (const [key, value] of Object.entries({ ...loose, unsorted: true })) entry.set(key, value);
  });
  await changeBoard(from, (doc) => cardsOf(doc).delete(cardId));
  return true;
}
