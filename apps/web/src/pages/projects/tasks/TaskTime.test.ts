import { describe, expect, it } from 'vitest';

import { formatDuration } from './TaskTime';

describe('formatDuration', () => {
  it('shows minutes, hours and minutes, or under a minute', () => {
    expect(formatDuration(0)).toBe('under a minute');
    expect(formatDuration(59_999)).toBe('under a minute');
    expect(formatDuration(12 * 60_000)).toBe('12m');
    expect(formatDuration((60 + 5) * 60_000)).toBe('1h 05m');
    expect(formatDuration(3 * 60 * 60_000)).toBe('3h 00m');
  });
});
