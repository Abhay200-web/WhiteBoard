import type { Card } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';
import { useState, type ReactNode } from 'react';

import type { TrashedCard } from '../../lib/cards';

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
}: {
  /** Latest first. */
  trash: readonly TrashedCard[];
  /** The project's boards in the trash, listed above the cards. */
  boards: ReactNode;
  /** How a card looks, shown small and inactive. */
  preview: (card: Card, stacked: number) => ReactNode;
  onRestore: (id: string) => void;
  onEmpty: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const days = new Map<string, TrashedCard[]>();
  for (const entry of trash) {
    const day = trashDay(entry.deletedAt);
    days.set(day, [...(days.get(day) ?? []), entry]);
  }

  return (
    <aside
      aria-label="Trash"
      className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-lg border border-line bg-surface p-3"
    >
      <h2 className="text-sm font-semibold">Trash</h2>
      {boards}
      {trash.length === 0 && <p className="text-sm text-muted">Deleted cards wait here.</p>}
      {[...days].map(([day, cards]) => (
        <section key={day} aria-label={day} className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-muted">{day}</h3>
          <ul className="flex flex-col gap-3">
            {cards.map(({ card, members }) => (
              <li key={card.id} className="flex flex-col gap-1">
                <div
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData(TRASH_DRAG_TYPE, card.id)}
                  className="cursor-grab overflow-hidden rounded-lg border border-line bg-surface shadow-sm"
                  style={{ height: Math.max(32, Math.min(card.height, 140)) }}
                >
                  <div inert className="h-full w-full">
                    {preview(card, members.length)}
                  </div>
                </div>
                <Button variant="ghost" onClick={() => onRestore(card.id)}>
                  Restore
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ))}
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
    </aside>
  );
}
