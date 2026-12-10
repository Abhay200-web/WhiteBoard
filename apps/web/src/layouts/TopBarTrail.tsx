import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Places in the top bar the open page can fill: `trail`, after "Home", says where it is;
 * `row`, under the bar and inside its shadow, holds a board's title row.
 */
export const TopBarSlots = createContext<{ trail: HTMLElement | null; row: HTMLElement | null }>({
  trail: null,
  row: null,
});

/** Shows `children` in the top bar's trail (a board's breadcrumb, for example). */
export function TopBarTrail({ children }: { children: ReactNode }) {
  const { trail } = useContext(TopBarSlots);
  return trail ? createPortal(children, trail) : null;
}

/** Shows `children` as the top bar's second row; in place when there is no top bar. */
export function TopBarRow({ children }: { children: ReactNode }) {
  const { row } = useContext(TopBarSlots);
  return row ? createPortal(children, row) : children;
}
