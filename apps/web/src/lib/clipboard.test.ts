import type { Card } from '@whiteboard/core';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { dropCards, patchCard, readCards, writeCard } from './cards';
import { copyCards, parseClip, pasteCards, recallClip, rememberClip } from './clipboard';

const note: Card = { id: 'n1', kind: 'note', x: 0, y: 0, width: 200, height: 100, text: 'Hi' };
const column: Card = {
  id: 'col',
  kind: 'column',
  x: 400,
  y: 0,
  width: 260,
  height: 120,
  title: 'Ideas',
  statusId: 's1',
};
const picture: Card = {
  id: 'img',
  kind: 'image',
  x: 0,
  y: 300,
  width: 240,
  height: 180,
  fileId: 'f1',
  name: 'a.png',
};
const line: Card = {
  id: 'l',
  kind: 'line',
  x: 0,
  y: 0,
  width: 100,
  height: 80,
  reversed: false,
  arrow: true,
};

/** A note stacked in a column, a picture, and an arrow from the column to the picture. */
function board() {
  const doc = new Y.Doc();
  for (const card of [note, column, picture, line]) writeCard(doc, card);
  dropCards(doc, [{ id: 'n1', x: 420, y: 60 }]);
  patchCard(doc, 'l', { from: 'col', to: 'img' });
  return doc;
}

describe('copying and pasting cards', () => {
  it('takes a column with its cards and keeps only ties between copied cards', () => {
    const cards = readCards(board());
    const copied = copyCards(cards, ['col', 'l']);
    expect(copied.map((c) => c.id).sort()).toEqual(['col', 'l', 'n1']);
    expect(copied.find((c) => c.id === 'l')).toMatchObject({ from: 'col', to: null });
    expect(copyCards(cards, ['n1'])[0]).toMatchObject({ columnId: null });
  });

  it('adds new cards around a point, still tied to each other', () => {
    const doc = board();
    const clip = { projectId: 'p1', cards: copyCards(readCards(doc), ['col', 'l', 'img']) };
    const target = new Y.Doc();
    const { ids, left } = pasteCards(target, clip, 'p1', { x: 1000, y: 1000 });
    expect(left).toBe(0);
    expect(ids).toHaveLength(4);
    const made = readCards(target);
    const stack = made.find((c) => c.kind === 'column')!;
    expect(stack.id).not.toBe('col');
    expect(stack).toMatchObject({ statusId: 's1' });
    expect(made.find((c) => c.kind === 'note')).toMatchObject({ columnId: stack.id });
    expect(made.find((c) => c.kind === 'line')).toMatchObject({
      from: stack.id,
      to: made.find((c) => c.kind === 'image')!.id,
    });
    const left_ = Math.min(...made.map((c) => c.x));
    const right = Math.max(...made.map((c) => c.x + c.width));
    expect(Math.abs((left_ + right) / 2 - 1000)).toBeLessThan(8);
  });

  it('leaves pictures and the status link behind in another project', () => {
    const doc = board();
    const clip = { projectId: 'p1', cards: copyCards(readCards(doc), ['col', 'img', 'l']) };
    const target = new Y.Doc();
    expect(pasteCards(target, clip, 'p2', { x: 0, y: 0 }).left).toBe(1);
    const made = readCards(target);
    expect(made.map((c) => c.kind).sort()).toEqual(['column', 'line', 'note']);
    expect(made.find((c) => c.kind === 'column')).toMatchObject({ statusId: null });
    expect(made.find((c) => c.kind === 'line')).toMatchObject({ to: null });
  });

  it('remembers the last copy and refuses anything that is not cards', () => {
    rememberClip({ projectId: 'p1', cards: [note] });
    expect(recallClip()?.cards).toEqual([note]);
    expect(parseClip('plain words')).toBeNull();
    expect(parseClip('{"projectId":"p1","cards":[{"kind":"note"}]}')).toBeNull();
  });
});
