import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@whiteboard/core';
import { describe, expect, it, vi } from 'vitest';

import { CardBody } from './CardBody';

const place = { id: 't1', x: 0, y: 0, width: 260, height: 120 };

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
      onTodo={() => {}}
      onNote={() => {}}
      onStrokes={() => {}}
      onDoneEditing={onDoneEditing}
    />,
  );
  return { onText, onDoneEditing };
}

function renderTodo(editing: boolean) {
  const onTodo = vi.fn();
  render(
    <CardBody
      card={{ ...place, kind: 'todo', title: '', items: [{ text: 'Sketch', done: false }] }}
      boardId="b1"
      projectId="p1"
      editing={editing}
      onText={() => {}}
      onThread={() => {}}
      onCells={() => {}}
      onTodo={onTodo}
      onNote={() => {}}
      onStrokes={() => {}}
      onDoneEditing={() => {}}
    />,
  );
  return onTodo;
}

describe('to-do card', () => {
  it('a tick is saved at once, without opening the editor', async () => {
    const onTodo = renderTodo(false);
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Sketch' }));
    expect(onTodo).toHaveBeenCalledWith('', [{ text: 'Sketch', done: true }]);
  });

  it('Enter adds an item, Backspace removes an empty one, and leaving saves once', async () => {
    const user = userEvent.setup();
    const onTodo = renderTodo(true);
    await user.type(screen.getByLabelText('Item 1'), '{Enter}Colour{Enter}');
    expect(screen.getByLabelText('Item 3')).toHaveFocus();
    await user.keyboard('{Backspace}');
    expect(screen.queryByLabelText('Item 3')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Item 2')).toHaveFocus();
    expect(onTodo).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');
    await user.type(screen.getByLabelText('List title'), 'Logo');
    await user.click(document.body);
    expect(onTodo).toHaveBeenCalledTimes(1);
    expect(onTodo).toHaveBeenCalledWith('Logo', [
      { text: 'Sketch', done: false },
      { text: 'Colour', done: false },
    ]);
  });
});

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
