import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@whiteboard/core';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { setToken } from '../../lib/api';
import { server } from '../../test/setup';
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

describe('link card', () => {
  it('shows the page picture kept on the Host above the site and title', async () => {
    setToken('tok');
    URL.createObjectURL = vi.fn(() => 'blob:picture');
    URL.revokeObjectURL = vi.fn();
    const key = 'c'.repeat(64);
    const asked = vi.fn();
    server.use(
      http.get(`*/boards/b1/link-pictures/${key}`, () => {
        asked();
        // A text body, as the other picture tests send: Node 22's fetch cannot take a jsdom Blob.
        return new HttpResponse('webp', { headers: { 'content-type': 'image/webp' } });
      }),
    );
    const { container } = render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <CardBody
          card={{
            ...place,
            kind: 'link',
            url: 'https://www.example.com/moodboard',
            title: 'Moodboard',
            description: 'Not shown when there is a picture',
            picture: { key, width: 608, height: 304 },
          }}
          boardId="b1"
          projectId="p1"
          editing={false}
          onText={() => {}}
          onThread={() => {}}
          onCells={() => {}}
          onTodo={() => {}}
          onNote={() => {}}
          onStrokes={() => {}}
          onDoneEditing={() => {}}
        />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(container.querySelector('img')).toHaveAttribute('src', 'blob:picture'),
    );
    expect(asked).toHaveBeenCalledOnce();
    expect(screen.getByText('https://www.example.com/moodboard')).toBeInTheDocument();
    expect(screen.getByText('Moodboard')).toBeInTheDocument();
    expect(screen.queryByText('Not shown when there is a picture')).not.toBeInTheDocument();
  });
});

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

describe('note being written on a board', () => {
  it('draws its text tools in the given place, and pressing them does not end the writing', async () => {
    const user = userEvent.setup();
    const tools = document.createElement('div');
    document.body.append(tools);
    const onNote = vi.fn();
    const onDoneEditing = vi.fn();
    render(
      <>
        <button type="button">Elsewhere</button>
        <CardBody
          card={{ ...place, kind: 'note', text: 'Plan' }}
          boardId="b1"
          projectId="p1"
          editing
          textTools={tools}
          onText={() => {}}
          onThread={() => {}}
          onCells={() => {}}
          onTodo={() => {}}
          onNote={onNote}
          onStrokes={() => {}}
          onDoneEditing={onDoneEditing}
        />
      </>,
    );
    const box = await screen.findByRole('textbox', { name: 'Note text' });
    const toolbar = await screen.findByRole('toolbar', { name: 'Formatting' });
    expect(tools).toContainElement(toolbar);

    await user.click(screen.getByRole('button', { name: 'Text style' }));
    // Milanote's six text colours.
    expect(
      within(screen.getByRole('group', { name: 'Text colour' }))
        .getAllByRole('button')
        .map((swatch) => swatch.getAttribute('aria-label')),
    ).toEqual(['Default', 'Blue', 'Green', 'Orange', 'Red', 'Grey']);
    await user.click(screen.getByRole('button', { name: 'Heading' }));
    expect(onDoneEditing).not.toHaveBeenCalled();
    await waitFor(() => expect(box).toHaveFocus());

    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(onDoneEditing).toHaveBeenCalledOnce();
    expect(onNote).toHaveBeenCalledOnce();
    tools.remove();
  });
});
