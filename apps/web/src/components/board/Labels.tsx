import { MAX_LABEL, MAX_LABELS, type Card } from '@whiteboard/core';
import { Button, Input, Modal } from '@whiteboard/ui';
import { useState } from 'react';

import { boardLabels, labelColour } from '../../lib/cards';

/** A card's labels, each a small tag in the colour its name gives it. */
export function LabelTags({ labels }: { labels: readonly string[] }) {
  return labels.map((name) => (
    <span
      key={name}
      data-label={name}
      style={{ background: labelColour(name) }}
      className="whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium text-white"
    >
      {name}
    </span>
  ));
}

/**
 * The labels of the chosen cards: tick one used on this board, or type a new name. A label is
 * ticked when all the cards have it. Changes apply at once.
 */
export function LabelsDialog({
  cards,
  ids,
  onSet,
  onClose,
}: {
  cards: readonly Card[];
  ids: readonly string[];
  onSet: (name: string, on: boolean) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const chosen = cards.filter((c) => ids.includes(c.id));
  const full = chosen.some((c) => (c.labels?.length ?? 0) >= MAX_LABELS);
  return (
    <Modal title="Labels" onClose={onClose}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onSet(name.trim(), true);
          setName('');
          // The button now greys out; focus left on it would be lost, and with it Escape.
          e.currentTarget.querySelector('input')?.focus();
        }}
      >
        <Input
          aria-label="New label"
          placeholder="New label"
          maxLength={MAX_LABEL}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
        />
        <Button type="submit" disabled={full || !name.trim()}>
          Add
        </Button>
      </form>
      <ul className="mt-3 space-y-1">
        {boardLabels(cards).map((label) => {
          const on = chosen.every((c) => c.labels?.includes(label));
          return (
            <li key={label}>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && full}
                  onChange={() => onSet(label, !on)}
                />
                <LabelTags labels={[label]} />
              </label>
            </li>
          );
        })}
      </ul>
      {full && <p className="mt-2 text-sm text-muted">A card holds up to {MAX_LABELS} labels.</p>}
    </Modal>
  );
}
