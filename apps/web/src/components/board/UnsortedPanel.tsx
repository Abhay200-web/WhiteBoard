import type { Card } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';
import type { ReactNode, Ref } from 'react';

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
  ref,
}: {
  cards: readonly Card[];
  /** How a card looks, shown small and inactive. */
  preview: (card: Card) => ReactNode;
  onPlace: (id: string) => void;
  ref: Ref<HTMLElement>;
}) {
  return (
    <aside
      ref={ref}
      aria-label="Unsorted"
      className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-surface p-3"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Unsorted</h2>
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">
          {cards.length}
        </span>
      </div>
      {cards.length === 0 && (
        <p className="text-sm text-muted">Drag a card here to put it aside for later.</p>
      )}
      <ul className="flex flex-col gap-3">
        {cards.map((card) => (
          <li key={card.id} data-unsorted={card.id} className="flex flex-col gap-1">
            <div
              draggable
              onDragStart={(e) => e.dataTransfer.setData(UNSORTED_DRAG_TYPE, card.id)}
              className="cursor-grab overflow-hidden rounded-lg border border-line bg-surface shadow-sm"
              style={{ height: Math.max(32, Math.min(card.height, 140)) }}
            >
              <div inert className="h-full w-full">
                {preview(card)}
              </div>
            </div>
            <Button variant="ghost" onClick={() => onPlace(card.id)}>
              Place on board
            </Button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
