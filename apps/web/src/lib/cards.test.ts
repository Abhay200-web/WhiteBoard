import type { Card } from '@whiteboard/core';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import {
  addTableColumn,
  addTableRow,
  columnAt,
  createUndoManager,
  detach,
  connectCards,
  shiftCards,
  boardLabels,
  setLabel,
  STACK,
  unheld,
  dropCards,
  duplicateCard,
  emptyTrash,
  readTrash,
  restoreCard,
  lineEnds,
  linePatch,
  moveLineEnd,
  editField,
  patchCard,
  setTableCell,
  readCards,
  removeCard,
  writeCard,
  orderCard,
  toggleReaction,
  stackColumns,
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

describe('cards stacked in a column', () => {
  const column: Card = {
    id: 'col',
    kind: 'column',
    x: 400,
    y: 0,
    width: 260,
    height: 120,
    title: 'Ideas',
  };
  const other: Card = { ...note, id: 'n2', y: 300, text: 'Second' };

  /** A board with the column and both notes dropped into it, the first note on top. */
  function stacked() {
    const doc = new Y.Doc();
    for (const card of [note, other, column]) writeCard(doc, card);
    dropCards(doc, [{ id: 'n1', x: 420, y: 60 }]);
    dropCards(doc, [{ id: 'n2', x: 420, y: 100 }]);
    return doc;
  }
  const shown = (doc: Y.Doc, id: string) => readCards(doc).find((c) => c.id === id)!;
  const order = (doc: Y.Doc) => readCards(doc).map((c) => c.id);

  it('lines dropped cards up under the title and grows the column around them', () => {
    const doc = stacked();
    expect(order(doc)).toEqual(['col', 'n1', 'n2']);
    expect(shown(doc, 'n1')).toMatchObject({ x: 408, y: 64, width: 244, height: 120 });
    expect(shown(doc, 'n2')).toMatchObject({ x: 408, y: 192, width: 244 });
    expect(shown(doc, 'col').height).toBe(320);
  });

  it('reorders by dropping higher up, and moves the stack with the column', () => {
    const doc = stacked();
    dropCards(doc, [{ id: 'n2', x: 420, y: 0 }]);
    expect(order(doc)).toEqual(['col', 'n2', 'n1']);
    // The column and one of its own cards dragged together: the card stays where it is in the stack.
    dropCards(doc, [
      { id: 'n1', x: 908, y: 192 },
      { id: 'col', x: 900, y: 0 },
    ]);
    expect(order(doc)).toEqual(['col', 'n2', 'n1']);
    expect(shown(doc, 'n1')).toMatchObject({ x: 908, columnId: 'col' });
  });

  it('frees a card dragged out, at its own width', () => {
    const doc = stacked();
    dropCards(doc, [{ id: 'n1', x: 0, y: 500 }]);
    expect(shown(doc, 'n1')).toMatchObject({ x: 0, y: 500, width: 200, columnId: null });
    expect(shown(doc, 'n2').y).toBe(64);
  });

  it('lets go of cards where they are, copies a column with them and deletes it with them', () => {
    const doc = stacked();
    const copy = duplicateCard(doc, 'col', 24)!;
    expect(readCards(doc).filter((c) => c.columnId === copy)).toHaveLength(2);
    removeCard(doc, copy);
    expect(order(doc)).toEqual(['col', 'n1', 'n2']);

    const twin = duplicateCard(doc, 'n1', 24)!;
    expect(order(doc)).toEqual(['col', 'n1', twin, 'n2']);

    detach(doc, ['col']);
    expect(shown(doc, 'n2')).toMatchObject({ x: 408, width: 200, columnId: null });
    removeCard(doc, 'col');
    expect(readCards(doc)).toHaveLength(3);
  });

  it('keeps lines and columns out of stacks', () => {
    const doc = new Y.Doc();
    writeCard(doc, column);
    writeCard(doc, { ...column, id: 'col2', x: 0 });
    dropCards(doc, [{ id: 'col2', x: 400, y: 0 }]);
    expect(shown(doc, 'col2').columnId).toBeUndefined();
  });
});

describe('lines attached to cards', () => {
  const left: Card = { ...note, id: 'a', x: 0, y: 0, width: 100, height: 100 };
  const right: Card = { ...left, id: 'b', x: 400 };
  const arrow: Card = {
    id: 'l',
    kind: 'line',
    x: 150,
    y: 300,
    width: 100,
    height: 80,
    reversed: false,
    arrow: true,
  };

  const line = (doc: Y.Doc) => {
    const card = readCards(doc).find((c) => c.id === 'l');
    if (card?.kind !== 'line') throw new Error('no line');
    return card;
  };
  const takeEnd = (doc: Y.Doc, end: 'from' | 'to', x: number, y: number) =>
    patchCard(doc, 'l', linePatch(moveLineEnd(readCards(doc), 'l', end, { x, y })!));

  /** Two cards side by side with the arrow attached from the left one to the right one. */
  function joined() {
    const doc = new Y.Doc();
    for (const card of [left, right, arrow]) writeCard(doc, card);
    takeEnd(doc, 'from', 50, 50);
    takeEnd(doc, 'to', 450, 50);
    return doc;
  }

  it('runs from the edge of one card to the edge of the other and follows them', () => {
    const doc = joined();
    expect(line(doc)).toMatchObject({ from: 'a', to: 'b' });
    expect(lineEnds(line(doc))).toEqual([
      { x: 104, y: 50 },
      { x: 396, y: 50 },
    ]);
    // The right card goes to the left of the other one: the arrow now points back at it.
    dropCards(doc, [{ id: 'b', x: -400, y: 0 }]);
    expect(lineEnds(line(doc))).toEqual([
      { x: -4, y: 50 },
      { x: -296, y: 50 },
    ]);
  });

  it('leaves an end taken off a card where it is put', () => {
    const doc = joined();
    takeEnd(doc, 'to', 50, 400);
    expect(line(doc)).toMatchObject({ from: 'a', to: null });
    expect(lineEnds(line(doc))).toEqual([
      { x: 50, y: 104 },
      { x: 50, y: 400 },
    ]);
  });

  it('does not attach both ends to one card', () => {
    const doc = joined();
    takeEnd(doc, 'to', 60, 60);
    expect(line(doc)).toMatchObject({ from: 'a', to: null });
  });

  it('moves only its free end when the line itself is dragged', () => {
    const doc = joined();
    takeEnd(doc, 'to', 304, 200);
    const before = line(doc);
    dropCards(doc, [{ id: 'l', x: before.x + 40, y: before.y }]);
    expect(line(doc)).toMatchObject({ from: 'a', to: null });
    expect(lineEnds(line(doc))[1]).toEqual({ x: 344, y: 200 });
  });

  it('stays in place when a card it holds is deleted or leaves, and copies come free', () => {
    const doc = joined();
    const copy = duplicateCard(doc, 'l', 24)!;
    expect(readCards(doc).find((c) => c.id === copy)).toMatchObject({ from: null, to: null });
    removeCard(doc, 'b');
    expect(line(doc)).toMatchObject({ from: 'a', to: null });
    expect(lineEnds(line(doc))[1]).toEqual({ x: 396, y: 50 });
    detach(doc, ['a']);
    expect(line(doc)).toMatchObject({ from: null });
    expect(lineEnds(line(doc))[0]).toEqual({ x: 104, y: 50 });
  });
});

describe('the trash', () => {
  const column: Card = {
    id: 'col',
    kind: 'column',
    x: 400,
    y: 0,
    width: 260,
    height: 120,
    title: 'Ideas',
  };

  it('keeps a deleted card and brings it back where it was, or where it is dropped', () => {
    const doc = new Y.Doc();
    writeCard(doc, note);
    removeCard(doc, 'n1');
    expect(readCards(doc)).toEqual([]);
    expect(readTrash(doc).map((t) => t.card.id)).toEqual(['n1']);

    restoreCard(doc, 'n1');
    expect(readCards(doc)).toEqual([note]);
    expect(readTrash(doc)).toEqual([]);

    removeCard(doc, 'n1');
    restoreCard(doc, 'n1', { x: 96, y: 64 });
    expect(readCards(doc)[0]).toMatchObject({ x: 96, y: 64, text: 'Hi' });
  });

  it('returns a stacked card to its column, and a column with its cards', () => {
    const doc = new Y.Doc();
    for (const card of [note, column]) writeCard(doc, card);
    dropCards(doc, [{ id: 'n1', x: 420, y: 60 }]);

    removeCard(doc, 'n1');
    restoreCard(doc, 'n1');
    expect(readCards(doc).find((c) => c.id === 'n1')).toMatchObject({ columnId: 'col' });

    removeCard(doc, 'col');
    expect(readTrash(doc)).toEqual([
      expect.objectContaining({ members: [expect.objectContaining({ id: 'n1' })] }),
    ]);
    restoreCard(doc, 'col', { x: 800, y: 0 });
    expect(readCards(doc)).toEqual([
      expect.objectContaining({ id: 'col', x: 800 }),
      expect.objectContaining({ id: 'n1', x: 808, columnId: 'col' }),
    ]);
    expect(readTrash(doc)).toEqual([]);
  });

  it('is emptied for good, and one undo step brings a deletion or an emptying back', () => {
    const doc = new Y.Doc();
    writeCard(doc, note);
    const undo = createUndoManager(doc);
    removeCard(doc, 'n1');
    undo.stopCapturing();
    emptyTrash(doc);
    expect(readTrash(doc)).toEqual([]);
    undo.undo();
    expect(readTrash(doc)).toHaveLength(1);
    undo.undo();
    expect(readCards(doc)).toEqual([note]);
    expect(readTrash(doc)).toEqual([]);
  });
});

describe('stacking order', () => {
  it('survives loading a board whose cards were added in separate sessions', () => {
    // Which order a document loads its entries in depends on random session ids, so try often.
    for (let run = 0; run < 20; run++) {
      let saved = Y.encodeStateAsUpdate(new Y.Doc());
      for (const id of ['first', 'second', 'third']) {
        const session = new Y.Doc();
        Y.applyUpdate(session, saved);
        writeCard(session, { ...note, id });
        saved = Y.encodeStateAsUpdate(session);
      }
      const loaded = new Y.Doc();
      Y.applyUpdate(loaded, saved);
      expect(readCards(loaded).map((c) => c.id)).toEqual(['first', 'second', 'third']);
    }
  });
});

describe('commands on several cards', () => {
  const at = (id: string, x: number): Card => ({ ...note, id, x, y: 0 });
  const column: Card = {
    id: 'col',
    kind: 'column',
    x: 900,
    y: 0,
    width: 260,
    height: 120,
    title: 'Ideas',
  };
  const lines = (doc: Y.Doc) => readCards(doc).filter((c) => c.kind === 'line');

  it('connects cards from left to right, once', () => {
    const doc = new Y.Doc();
    for (const card of [at('c', 600), at('a', 0), at('b', 300)]) writeCard(doc, card);
    expect(connectCards(doc, ['a', 'b', 'c'])).toHaveLength(2);
    expect(lines(doc).map((l) => [l.from, l.to, l.arrow])).toEqual([
      ['a', 'b', true],
      ['b', 'c', true],
    ]);
    expect(connectCards(doc, ['c', 'b', 'a'])).toEqual([]);
  });

  it('moves cards without stacking them, and leaves stacked cards to their column', () => {
    const doc = new Y.Doc();
    for (const card of [at('a', 0), at('b', 300), column]) writeCard(doc, card);
    dropCards(doc, [{ id: 'b', x: 920, y: 60 }]);
    shiftCards(doc, [
      { id: 'a', x: 920, y: 64 },
      { id: 'b', x: 0, y: 0 },
    ]);
    const shown = (id: string) => readCards(doc).find((c) => c.id === id)!;
    expect(shown('a')).toMatchObject({ x: 920, y: 64 });
    expect(shown('a').columnId).toBeUndefined();
    expect(shown('b')).toMatchObject({ x: 908, columnId: 'col' });
  });
});

describe('locked cards', () => {
  const column: Card = {
    id: 'col',
    kind: 'column',
    x: 900,
    y: 0,
    width: 260,
    height: 120,
    title: 'Ideas',
  };

  it('stay put, and so does a column holding one', () => {
    const doc = new Y.Doc();
    for (const card of [{ ...note, id: 'a' }, { ...note, id: 'b' }, column]) writeCard(doc, card);
    dropCards(doc, [{ id: 'b', x: 920, y: 60 }]);
    patchCard(doc, 'b', { locked: true });
    expect(unheld(readCards(doc), ['a', 'b', 'col', 'a-child-board'])).toEqual([
      'a',
      'a-child-board',
    ]);
    patchCard(doc, 'a', { locked: true, x: 0, y: 0 });
    shiftCards(doc, [{ id: 'a', x: 50, y: 50 }]);
    expect(readCards(doc).find((c) => c.id === 'a')).toMatchObject({ x: 0, y: 0 });
  });

  it('are copied unlocked, with their colour', () => {
    const doc = new Y.Doc();
    writeCard(doc, { ...note, id: 'a', locked: true, tint: '#3366cc' });
    const copy = duplicateCard(doc, 'a', 24)!;
    const made = readCards(doc).find((c) => c.id === copy)!;
    expect(made.tint).toBe('#3366cc');
    expect(made.locked).toBeUndefined();
  });
});

describe('labels', () => {
  it('are added once, offered across the board, and taken off', () => {
    const doc = new Y.Doc();
    for (const id of ['a', 'b']) writeCard(doc, { ...note, id });
    setLabel(doc, ['a'], 'Urgent', true);
    setLabel(doc, ['a', 'b'], 'Urgent', true);
    setLabel(doc, ['b'], 'Idea', true);
    expect(boardLabels(readCards(doc))).toEqual(['Idea', 'Urgent']);
    expect(readCards(doc).map((c) => c.labels)).toEqual([['Urgent'], ['Urgent', 'Idea']]);
    setLabel(doc, ['a', 'b'], 'Urgent', false);
    expect(boardLabels(readCards(doc))).toEqual(['Idea']);
  });

  it('get room under a card in a column', () => {
    const doc = new Y.Doc();
    writeCard(doc, { id: 'col', kind: 'column', x: 0, y: 0, width: 260, height: 40, title: 'T' });
    writeCard(doc, { ...note, id: 'a', columnId: 'col', slot: 1 });
    writeCard(doc, { ...note, id: 'b', columnId: 'col', slot: 2 });
    const below = () => readCards(doc).find((c) => c.id === 'b')!.y;
    const before = below();
    setLabel(doc, ['a'], 'Idea', true);
    expect(below() - before).toBe(STACK.under);
  });
});

describe('a collapsed column', () => {
  const column: Card = {
    id: 'col',
    kind: 'column',
    x: 0,
    y: 0,
    width: 300,
    height: 400,
    title: 'Ideas',
  };
  const inside: Card = { ...note, columnId: 'col', x: 0, y: 0 };

  it('shows its title only, and hides the cards stacked in it', () => {
    const open = stackColumns([column, inside]);
    expect(open.map((c) => c.id)).toEqual(['col', 'n1']);
    const openColumn = open.find((c) => c.id === 'col')!;
    expect(openColumn.height).toBeGreaterThan(40);

    const shut = stackColumns([{ ...column, collapsed: true }, inside]);
    expect(shut.map((c) => c.id)).toEqual(['col']);
    const shutColumn = shut.find((c) => c.id === 'col')!;
    expect(shutColumn.height).toBeLessThan(openColumn.height);
  });
});
