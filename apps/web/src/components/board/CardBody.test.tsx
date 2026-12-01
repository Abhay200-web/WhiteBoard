import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@whiteboard/core';
import { describe, expect, it, vi } from 'vitest';

import { CardBody } from './CardBody';

type SwatchCard = Extract<Card, { kind: 'swatch' }>;

const swatch: SwatchCard = {
  id: 's1',
  kind: 'swatch',
  x: 0,
  y: 0,
  width: 180,
  height: 150,
  color: '#1e88e5',
};

function editSwatch(onText = vi.fn(), onDoneEditing = vi.fn()) {
  render(
    <CardBody
      card={swatch}
      boardId="b1"
      projectId="p1"
      editing
      onText={onText}
      onThread={() => {}}
      onCells={() => {}}
      onDoneEditing={onDoneEditing}
    />,
  );
  return { onText, onDoneEditing };
}

describe('colour card editor', () => {
  it('picking a colour fills the code, and leaving saves it', async () => {
    const user = userEvent.setup();
    const { onText, onDoneEditing } = editSwatch();

    fireEvent.change(screen.getByLabelText('Pick colour'), { target: { value: '#00ff00' } });
    expect(screen.getByLabelText('Colour code')).toHaveValue('#00ff00');
    expect(onText).not.toHaveBeenCalled();

    await user.click(document.body);
    expect(onText).toHaveBeenCalledWith('#00ff00');
    expect(onDoneEditing).toHaveBeenCalled();
  });

  it('a typed code moves the picker when it is a hex colour, and is passed on when it is not', async () => {
    const user = userEvent.setup();
    const { onText } = editSwatch();
    const code = screen.getByLabelText('Colour code');

    await user.clear(code);
    await user.type(code, '#ABCDEF');
    expect(screen.getByLabelText('Pick colour')).toHaveValue('#abcdef');

    // Not a hex colour: the picker shows the card's saved colour; the save refuses it (cards.test.ts).
    await user.clear(code);
    await user.type(code, 'blue');
    expect(screen.getByLabelText('Pick colour')).toHaveValue('#1e88e5');

    await user.click(document.body);
    expect(onText).toHaveBeenCalledWith('blue');
  });
});
