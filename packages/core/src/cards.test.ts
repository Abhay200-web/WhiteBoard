import { describe, expect, it } from 'vitest';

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

  it('accepts a colour swatch with a hex code, and names the nearest plain colour', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'swatch', color: '#1e88e5' }).success).toBe(true);
    expect(cardSchema.safeParse({ ...place, kind: 'swatch', color: 'blue' }).success).toBe(false);
    expect(colourName('#0000ff')).toBe('Blue');
    expect(colourName('#fafafa')).toBe('White');
    expect(colourName('#ff0000')).toBe('Red');
  });

  it('refuses a line without its direction flags', () => {
    expect(cardSchema.safeParse({ ...place, kind: 'line' }).success).toBe(false);
  });
});
