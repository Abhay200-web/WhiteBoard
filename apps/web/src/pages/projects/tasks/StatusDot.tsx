/** A small dot in a status's colour. Nothing is shown for a status without one. */
export function StatusDot({ color }: { color: string | null }) {
  if (!color) return null;
  return (
    <span
      aria-hidden
      data-testid="status-dot"
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}
