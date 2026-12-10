import { describe, expect, it } from 'vitest';

import { formatAgo, formatDate } from './format';

describe('formatAgo', () => {
  const now = Date.UTC(2026, 11, 10, 12);
  const minutes = (n: number) => now - n * 60_000;

  it('says how long ago, in the largest whole unit', () => {
    expect(formatAgo(now, now)).toBe('just now');
    expect(formatAgo(minutes(1), now)).toBe('1 minute ago');
    expect(formatAgo(minutes(59), now)).toBe('59 minutes ago');
    expect(formatAgo(minutes(60), now)).toBe('1 hour ago');
    expect(formatAgo(minutes(4 * 24 * 60), now)).toBe('4 days ago');
  });

  it('gives the date after a month', () => {
    const old = minutes(31 * 24 * 60);
    expect(formatAgo(old, now)).toBe(formatDate(old));
  });
});
