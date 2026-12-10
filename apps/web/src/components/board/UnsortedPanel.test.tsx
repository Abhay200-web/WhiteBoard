import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@whiteboard/core';
import { describe, expect, it, vi } from 'vitest';

import { UnsortedPanel } from './UnsortedPanel';

const card = (id: string, text: string) => ({ id, text, height: 60 }) as unknown as Card;

describe('UnsortedPanel', () => {
  it('shows how many cards are parked and lists them', () => {
    render(
      <UnsortedPanel
        ref={() => {}}
        cards={[card('a', 'One'), card('b', 'Two')]}
        preview={(c) => (c as unknown as { text: string }).text}
        onPlace={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const panel = screen.getByRole('complementary', { name: 'Unsorted' });
    expect(within(panel).getByText('2')).toBeInTheDocument();
    expect(within(panel).getByText('One')).toBeInTheDocument();
    expect(within(panel).getByText('Two')).toBeInTheDocument();
  });

  it('Close closes the panel', async () => {
    const onClose = vi.fn();
    render(
      <UnsortedPanel
        ref={() => {}}
        cards={[]}
        preview={() => null}
        onPlace={vi.fn()}
        onClose={onClose}
      />,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('shows zero and the hint when nothing is parked', () => {
    render(
      <UnsortedPanel
        ref={() => {}}
        cards={[]}
        preview={() => null}
        onPlace={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const panel = screen.getByRole('complementary', { name: 'Unsorted' });
    expect(within(panel).getByText('0')).toBeInTheDocument();
    expect(
      within(panel).getByText('Drag a card here to put it aside for later.'),
    ).toBeInTheDocument();
  });
});
