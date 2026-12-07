import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The place in the top bar, after "Home", where the open page shows where it is. */
export const TrailSlot = createContext<HTMLElement | null>(null);

/** Shows `children` in the top bar's trail (a board's breadcrumb, for example). */
export function TopBarTrail({ children }: { children: ReactNode }) {
  const slot = useContext(TrailSlot);
  return slot ? createPortal(children, slot) : null;
}
