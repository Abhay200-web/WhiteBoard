import { describe, expect, it } from 'vitest';

import { nextOccurrence } from './recurrence';

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();

describe('nextOccurrence', () => {
  it('moves a day, a week or a calendar month on, keeping the local time', () => {
    const start = at(2027, 3, 1);
    expect(nextOccurrence(start, 'daily')).toBe(at(2027, 3, 2));
    expect(nextOccurrence(start, 'weekly')).toBe(at(2027, 3, 8));
    expect(nextOccurrence(start, 'monthly')).toBe(at(2027, 4, 1));
  });

  it('a weekly step crosses a month end', () => {
    expect(nextOccurrence(at(2027, 3, 28), 'weekly')).toBe(at(2027, 4, 4));
  });
});
