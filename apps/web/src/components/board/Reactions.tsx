import { REACTION_EMOJI, type Reaction } from '@whiteboard/core';
import { cn } from '@whiteboard/ui';

import { reactionGroups } from '../../lib/cards';

/** The reactions under a card: one chip per emoji with its count. A click adds or takes back mine. */
export function ReactionChips({
  reactions,
  userId,
  onToggle,
}: {
  reactions: readonly Reaction[];
  userId: string;
  onToggle: (emoji: string) => void;
}) {
  return reactionGroups(reactions).map(({ emoji, people }) => {
    const mine = people.some((p) => p.userId === userId);
    return (
      <button
        key={emoji}
        type="button"
        aria-pressed={mine}
        aria-label={`${emoji} ${people.length}`}
        title={people.map((p) => p.name).join(', ')}
        onClick={() => onToggle(emoji)}
        className={cn(
          'rounded-full border bg-surface px-2 py-0.5 text-xs shadow-sm',
          mine ? 'border-accent' : 'border-line',
        )}
      >
        {emoji} {people.length}
      </button>
    );
  });
}

/** The row of emoji in a card's right-click menu. */
export function ReactionPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <li role="none" className="flex gap-1 border-b border-line pb-1">
      {REACTION_EMOJI.map((emoji) => (
        <button
          key={emoji}
          type="button"
          role="menuitem"
          aria-label={`React ${emoji}`}
          onClick={() => onPick(emoji)}
          className="rounded px-1.5 py-1 hover:bg-surface-2"
        >
          {emoji}
        </button>
      ))}
    </li>
  );
}
