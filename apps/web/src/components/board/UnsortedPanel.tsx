import type { Card } from '@whiteboard/core';
import type { ReactNode, Ref } from 'react';

import { PanelCard, SidePanel } from './SidePanel';

/** What a card dragged out of the panel carries. */
export const UNSORTED_DRAG_TYPE = 'application/x-whiteboard-card';

/**
 * A board's Unsorted inbox: cards parked off the canvas. Drag one onto the board (or press Place);
 * drag a card from the board onto this panel to park it.
 */
export function UnsortedPanel({
  cards,
  preview,
  onPlace,
  onClose,
  ref,
}: {
  cards: readonly Card[];
  /** How a card looks, shown small and inactive. */
  preview: (card: Card) => ReactNode;
  onPlace: (id: string) => void;
  onClose: () => void;
  ref: Ref<HTMLElement>;
}) {
  return (
    <SidePanel ref={ref} label="Unsorted" onClose={onClose}>
      {cards.length === 0 && (
        <p className="m-auto max-w-48 text-center text-muted">
          Drag a card here to put it aside for later.
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {cards.map((card) => (
          <li key={card.id} data-unsorted={card.id} className="flex flex-col gap-1">
            <PanelCard
              height={card.height}
              onDragStart={(e) => e.dataTransfer.setData(UNSORTED_DRAG_TYPE, card.id)}
              action="Place on board"
              onAction={() => onPlace(card.id)}
            >
              {preview(card)}
            </PanelCard>
          </li>
        ))}
      </ul>
    </SidePanel>
  );
}
