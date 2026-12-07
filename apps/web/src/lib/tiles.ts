/** Pale tile colours, as Milanote gives a new board, for anything with no colour of its own. */
const PALE = ['#ead5c5', '#d5e3ea', '#dcead5', '#e6d5ea', '#eae5c5', '#d5eae6'];

/** The same pale colour for the same id, every time. */
export function paleFor(id: string) {
  let sum = 0;
  for (const ch of id) sum = (sum + ch.charCodeAt(0)) % PALE.length;
  return PALE[sum]!;
}

/** Up to two letters for a tile: the first letters of the first two words. */
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}
