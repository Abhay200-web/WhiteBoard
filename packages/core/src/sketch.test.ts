import { describe, expect, it } from 'vitest';

import { SKETCH_MAX_POINTS, SKETCH_MAX_STROKES, cardSchema } from './cards';

const sketch = (strokes: unknown[]) => ({
  id: 's1',
  kind: 'sketch',
  x: 0,
  y: 0,
  width: 240,
  height: 180,
  strokes,
});

describe('sketch card', () => {
  it('reads a drawing with its strokes', () => {
    const parsed = cardSchema.safeParse(
      sketch([
        {
          color: '#1e88e5',
          points: [
            [1, 2],
            [3.5, 4],
          ],
        },
      ]),
    );
    expect(parsed.success).toBe(true);
  });

  it('reads an empty sketch', () => {
    expect(cardSchema.safeParse(sketch([])).success).toBe(true);
  });

  it('skips a stroke with a colour that is not a hex colour', () => {
    expect(cardSchema.safeParse(sketch([{ color: 'blue', points: [[1, 1]] }])).success).toBe(false);
  });

  it('skips a stroke with too many points or a sketch with too many strokes', () => {
    const longStroke = {
      color: '#000000',
      points: Array.from({ length: SKETCH_MAX_POINTS + 1 }, () => [0, 0]),
    };
    expect(cardSchema.safeParse(sketch([longStroke])).success).toBe(false);

    const stroke = { color: '#000000', points: [[0, 0]] };
    const tooMany = Array.from({ length: SKETCH_MAX_STROKES + 1 }, () => stroke);
    expect(cardSchema.safeParse(sketch(tooMany)).success).toBe(false);
  });
});
