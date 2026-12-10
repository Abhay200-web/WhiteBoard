import type { Card } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';
import { useState, type ReactNode } from 'react';

import type { TrashedCard } from '../../lib/cards';
import { PanelCard, SidePanel } from './SidePanel';

/** What a card dragged out of the trash carries. */
export const TRASH_DRAG_TYPE = 'application/x-whiteboard-trash';

/** "Today", "Yesterday" or the date a card was deleted on. */
export function trashDay(deletedAt: number, now = Date.now()): string {
  const day = new Date(deletedAt).toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === new Date(now).toDateString()) return 'Today';
  if (day === yesterday.toDateString()) return 'Yesterday';
  return new Date(deletedAt).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * A board's trash: deleted cards by the day they went. Drag one onto the board, or press Restore
 * to put it back where it was.
 */
export function TrashPanel({
  trash,
  boards,
  preview,
  onRestore,
  onEmpty,
  onClose,
}: {
  /** Latest first. */
  trash: readonly TrashedCard[];
  /** The project's boards in the trash, listed above the cards. */
  boards: ReactNode;
  /** How a card looks, shown small and inactive. */
  preview: (card: Card, stacked: number) => ReactNode;
  onRestore: (id: string) => void;
  onEmpty: () => void;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const days = new Map<string, TrashedCard[]>();
  for (const entry of trash) {
    const day = trashDay(entry.deletedAt);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }

  return (
    <SidePanel label="Trash" count={trash.length} onClose={onClose}>
      {trash.length > 0 && (
        <Button
          variant="secondary"
          onBlur={() => setAsking(false)}
          onClick={() => {
            if (asking) onEmpty();
            setAsking(!asking);
          }}
        >
          {asking ? 'Press again to delete for good' : 'Empty trash'}
        </Button>
      )}
      {boards}
      {trash.length === 0 && <p className="text-muted">Deleted cards wait here.</p>}
      {[...days].map(([day, cards]) => (
        <section key={day} aria-label={day} className="flex flex-col gap-3">
          <h3 className="text-[10.8px] font-semibold text-faint">{day}</h3>
          <ul className="flex flex-col gap-3">
            {cards.map(({ card, members }) => (
              <li key={card.id} className="flex flex-col gap-1">
                <PanelCard
                  height={card.height}
                  onDragStart={(e) => e.dataTransfer.setData(TRASH_DRAG_TYPE, card.id)}
                  action="Restore"
                  onAction={() => onRestore(card.id)}
                >
                  {preview(card, members.length)}
                </PanelCard>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </SidePanel>
  );
}
