import type { Card } from '@whiteboard/core';
import { Button } from '@whiteboard/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import type { TrashedCard } from '../../lib/cards';
import { PanelCard } from './SidePanel';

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
 * A board's trash, as Milanote's (measured 2026-12-10): a pop-over beside the toolbar's Trash
 * button, 344 px wide and at most 432 px tall, canvas grey with the menu shadow. Deleted cards are
 * listed by the day they went; drag one onto the board, or press Restore to put it back where it
 * was. Escape, a click outside or the Trash button closes it.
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

  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (!box.current?.contains(target) && !target.closest('[data-trash-toggle]')) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <aside
      ref={box}
      aria-label="Trash"
      className="absolute bottom-3 left-[75px] z-30 flex max-h-[min(432px,calc(100%-24px))] w-[344px] flex-col gap-3 overflow-y-auto rounded-[7.2px] bg-bg px-[17px] pt-2 pb-4 shadow-menu"
    >
      {boards}
      {trash.length === 0 && (
        <p className="py-16 text-center text-muted">Deleted cards wait here.</p>
      )}
      {[...days].map(([day, cards]) => (
        <section key={day} aria-label={day} className="flex flex-col gap-3">
          <h3 className="text-center text-[10.8px] text-faint">{day}</h3>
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
      {trash.length > 0 && (
        <div className="flex flex-col items-center gap-2 border-t border-black/10 pt-3">
          <p className="text-muted">End of the trash</p>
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
        </div>
      )}
    </aside>
  );
}
