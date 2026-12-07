import { expect, it } from 'vitest';

import { initials, paleFor } from './tiles';

it('takes the first letters of the first two words', () => {
  expect(initials('Crush Beauty launch')).toBe('CB');
  expect(initials('  look ')).toBe('L');
  expect(initials('')).toBe('');
});

it('gives the same pale colour for the same id', () => {
  expect(paleFor('abc')).toBe(paleFor('abc'));
  expect(paleFor('abc')).toMatch(/^#[0-9a-f]{6}$/);
});
