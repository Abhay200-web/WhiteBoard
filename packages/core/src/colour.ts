/** A colour as `#rrggbb`, lower or upper case. */
export const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/** Plain names for the colour swatch card. The nearest one is shown under the code. */
const NAMED: ReadonlyArray<readonly [string, string]> = [
  ['Black', '#000000'],
  ['White', '#ffffff'],
  ['Grey', '#808080'],
  ['Red', '#ff0000'],
  ['Orange', '#ff8000'],
  ['Yellow', '#ffff00'],
  ['Green', '#008000'],
  ['Teal', '#008080'],
  ['Cyan', '#00ffff'],
  ['Blue', '#0000ff'],
  ['Navy', '#000080'],
  ['Purple', '#800080'],
  ['Pink', '#ff80c0'],
  ['Brown', '#804000'],
  ['Beige', '#f5f5dc'],
];

/** The name of the nearest plain colour to `hex` (by distance in RGB). */
export function colourName(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let best = NAMED[0]![0];
  let bestDistance = Infinity;
  for (const [name, value] of NAMED) {
    const [nr, ng, nb] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16));
    const distance = (r! - nr!) ** 2 + (g! - ng!) ** 2 + (b! - nb!) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = name;
    }
  }
  return best;
}
