import { describe, expect, it } from 'vitest';

import { cardSchema } from './cards';

const drive = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  kind: 'drive',
  x: 0,
  y: 0,
  width: 240,
  height: 180,
  fileId: 'logo1',
  name: 'logo.png',
  mimeType: 'image/png',
  ...over,
});

describe('Drive card', () => {
  it('reads a Drive file with its name and type', () => {
    expect(cardSchema.safeParse(drive()).success).toBe(true);
  });

  it('skips a card without a file id, or with one longer than 200 characters', () => {
    expect(cardSchema.safeParse(drive({ fileId: '' })).success).toBe(false);
    expect(cardSchema.safeParse(drive({ fileId: 'x'.repeat(201) })).success).toBe(false);
  });
});
