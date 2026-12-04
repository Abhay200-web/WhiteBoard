import { describe, expect, it } from 'vitest';

import { templateCards } from './boardTemplates';
import { cardSchema } from './cards';
import { colourName } from './colour';

const place = { id: 'c1', x: 0, y: 0, width: 100, height: 50 };

describe('card shapes', () => {
  it('accepts a column and a line', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'column', title: 'Ideas' }).success).toBe(true);
    expect(
      cardSchema.safeParse({ ...place, kind: 'line', reversed: true, arrow: true }).success,
    ).toBe(true);
  });

  it('accepts a task card, and a column linked to a status or not', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'task', taskId: 't1' }).success).toBe(true);
    expect(
      cardSchema.safeParse({ ...place, kind: 'column', title: 'Doing', statusId: 's2' }).success,
    ).toBe(true);
    expect(cardSchema.safeParse({ ...place, kind: 'column', title: 'Plain' }).success).toBe(true);
  });

  it('accepts a heading with text, and refuses one that is too long', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'heading', text: 'Phase 2' }).success).toBe(true);
    expect(cardSchema.safeParse({ ...place, kind: 'heading', text: 'x'.repeat(301) }).success).toBe(
      false,
    );
  });

  it('accepts a table of text cells, and refuses too many rows or a long cell', () => {
    const cells = [
      ['Name', 'Due'],
      ['Logo', ''],
    ];
    expect(cardSchema.safeParse({ ...place, kind: 'table', cells }).success).toBe(true);
    expect(
      cardSchema.safeParse({
        ...place,
        kind: 'table',
        cells: Array.from({ length: 21 }, () => ['']),
      }).success,
    ).toBe(false);
    expect(
      cardSchema.safeParse({ ...place, kind: 'table', cells: [['x'.repeat(301)]] }).success,
    ).toBe(false);
  });

  it('accepts a colour swatch with a hex code, and names the nearest plain colour', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'swatch', color: '#1e88e5' }).success).toBe(true);
    expect(cardSchema.safeParse({ ...place, kind: 'swatch', color: 'blue' }).success).toBe(false);
    expect(colourName('#0000ff')).toBe('Blue');
    expect(colourName('#fafafa')).toBe('White');
    expect(colourName('#ff0000')).toBe('Red');
  });

  it('accepts a comment card with replies, and refuses a reply with no text', () => {
    const reply = {
      id: 'r1',
      authorId: 'u1',
      authorName: 'Mia',
      body: 'Looks good',
      mentions: [],
      createdAt: 1,
      editedAt: null,
    };
    expect(cardSchema.safeParse({ ...place, kind: 'comment', thread: [reply] }).success).toBe(true);
    expect(cardSchema.safeParse({ ...place, kind: 'comment', thread: [] }).success).toBe(true);
    expect(
      cardSchema.safeParse({ ...place, kind: 'comment', thread: [{ ...reply, body: '  ' }] })
        .success,
    ).toBe(false);
  });

  it('refuses a line without its direction flags', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'line' }).success).toBe(false);
  });
});

describe('to-do card', () => {
  const todo = { id: 't', kind: 'todo', x: 0, y: 0, width: 260, height: 120, title: '' };
  const item = { text: 'a', done: false };

  it('holds a checklist within its limits, and a board template keeps it', () => {
    const card = cardSchema.parse({ ...todo, items: [item] });
    expect(templateCards([card])).toEqual([card]);
    expect(cardSchema.safeParse({ ...todo, items: Array(101).fill(item) }).success).toBe(false);
  });
});
