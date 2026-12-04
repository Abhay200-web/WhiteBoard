import type { Card } from '@whiteboard/core';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  addTableColumn,
  addTableRow,
  columnAt,
  createUndoManager,
  editField,
  patchCard,
  setTableCell,
  readCards,
  removeCard,
  writeCard,
  orderCard,
  toggleReaction,
} from './cards';

const note: Card = { id: 'n1', kind: 'note', x: 10, y: 20, width: 200, height: 120, text: 'Hi' };

describe('cards in the live document', () => {
  it('writes, reads back and removes a card', () => {
    const doc = new Y.Doc();
    writeCard(doc, note);
    expect(readCards(doc)).toEqual([note]);
    removeCard(doc, 'n1');
    expect(readCards(doc)).toEqual([]);
  });

  it('moves a card without losing an edit to its text made at the same time', () => {
    const a = new Y.Doc();
    writeCard(a, note);
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

    // One person moves the card while the other edits its text.
    patchCard(a, 'n1', { x: 300, y: 40 });
    patchCard(b, 'n1', { text: 'Edited' });
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

    expect(readCards(a)[0]).toMatchObject({ x: 300, y: 40, text: 'Edited' });
    expect(readCards(b)).toEqual(readCards(a));
  });

  it('skips a card that does not match its kind instead of showing it broken', () => {
    const doc = new Y.Doc();
    writeCard(doc, note);
    doc.getMap<Y.Map<unknown>>('cards').set('bad', new Y.Map([['kind', 'note']]));
    expect(readCards(doc).map((c) => c.id)).toEqual(['n1']);
  });
});

describe('undo and redo', () => {
  it('undoes and redoes a person’s own card, but not someone else’s change', () => {
    const doc = new Y.Doc();
    const undo = createUndoManager(doc);
    writeCard(doc, note);
    expect(readCards(doc)).toHaveLength(1);
    undo.undo();
    expect(readCards(doc)).toEqual([]);
    undo.redo();
    expect(readCards(doc)).toHaveLength(1);

    // A change made elsewhere arrives with another origin and is not undone here.
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    writeCard(other, { ...note, id: 'n2' });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other), 'remote');
    undo.undo();
    expect(readCards(doc).map((c) => c.id)).toEqual(['n2']);
  });
});

describe('finding the column under a point', () => {
  const column = (id: string, x: number, statusId?: string): Card => ({
    id,
    kind: 'column',
    x,
    y: 0,
    width: 100,
    height: 100,
    title: id,
    statusId,
  });

  it('returns the column the point is over, the top one if they overlap, and ignores the dragged card', () => {
    const cards = [column('a', 0, 's1'), column('b', 50, 's2'), column('c', 400)];
    expect(columnAt(cards, { x: 20, y: 20 })?.id).toBe('a');
    expect(columnAt(cards, { x: 70, y: 20 })?.id).toBe('b');
    expect(columnAt(cards, { x: 200, y: 20 })).toBeNull();
    expect(columnAt(cards, { x: 20, y: 20 }, 'a')).toBeNull();
  });

  it('changes one table cell, adds rows and columns, and stops at the limits', () => {
    const table = [['a', 'b'], ['c']];
    // A short row is padded so every row has the same width.
    expect(setTableCell(table, 1, 1, 'd')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(addTableRow(table)).toEqual([
      ['a', 'b'],
      ['c', ''],
      ['', ''],
    ]);
    expect(addTableColumn(table)).toEqual([
      ['a', 'b', ''],
      ['c', '', ''],
    ]);
    const full = Array.from({ length: 20 }, () => ['']);
    expect(addTableRow(full)).toBeNull();
    expect(addTableColumn([Array.from({ length: 10 }, () => '')])).toBeNull();
  });

  it('edits a heading text and a colour code, and refuses a colour that is not hex', () => {
    const heading: Card = {
      id: 'h',
      kind: 'heading',
      x: 0,
      y: 0,
      width: 300,
      height: 50,
      text: '',
    };
    const swatch: Card = {
      id: 's',
      kind: 'swatch',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      color: '#000000',
    };
    expect(editField(heading, 'Phase 2')).toEqual({ text: 'Phase 2' });
    expect(editField(swatch, ' #1E88E5 ')).toEqual({ color: '#1e88e5' });
    expect(editField(swatch, 'blue')).toBeNull();
  });
});

describe('card order', () => {
  it('brings to front and sends to back, and a new card still goes on top', () => {
    const doc = new Y.Doc();
    const add = (id: string) =>
      writeCard(doc, { id, kind: 'note', x: 0, y: 0, width: 10, height: 10, text: '' });
    const order = () => readCards(doc).map((c) => c.id);
    add('a');
    add('b');
    orderCard(doc, 'a', 'front');
    expect(order()).toEqual(['b', 'a']);
    add('c');
    expect(order()).toEqual(['b', 'a', 'c']);
    orderCard(doc, 'c', 'back');
    expect(order()).toEqual(['c', 'b', 'a']);
  });
});

describe('reactions', () => {
  it('adds a reaction per person and emoji, and takes it back on a second press', () => {
    const doc = new Y.Doc();
    writeCard(doc, { id: 'a', kind: 'note', x: 0, y: 0, width: 10, height: 10, text: '' });
    const ana = { emoji: '👍', userId: 'u1', name: 'Ana' };
    const ben = { emoji: '👍', userId: 'u2', name: 'Ben' };
    toggleReaction(doc, 'a', ana);
    toggleReaction(doc, 'a', ben);
    expect(readCards(doc)[0]!.reactions).toEqual([ana, ben]);
    toggleReaction(doc, 'a', ana);
    expect(readCards(doc)[0]!.reactions).toEqual([ben]);
  });
});
