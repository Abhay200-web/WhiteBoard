import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Card, CardReply } from '@whiteboard/core';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { Providers } from '../../App';
import { setToken } from '../../lib/api';
import { mockHost, OWNER } from '../../test/render';
import { server } from '../../test/setup';
import { CommentBody } from './CommentBody';

type CommentCard = Extract<Card, { kind: 'comment' }>;

const card = (thread: CardReply[]): CommentCard => ({
  id: 'c1',
  kind: 'comment',
  x: 0,
  y: 0,
  width: 280,
  height: 240,
  thread,
});

const reply = (over: Partial<CardReply>): CardReply => ({
  id: 'r1',
  authorId: 'u1',
  authorName: 'Owner',
  body: 'First',
  mentions: [],
  createdAt: Date.UTC(2026, 10, 29, 10),
  editedAt: null,
  ...over,
});

/** Renders the thread signed in as OWNER (id `u1`); no one is mentioned in these tests. */
function renderThread(thread: CardReply[]) {
  setToken('test-token');
  mockHost({}, OWNER);
  server.use(http.get('*/projects/p1', () => HttpResponse.json({})));
  const onThread = vi.fn();
  render(
    <Providers>
      <CommentBody card={card(thread)} boardId="b1" projectId="p1" onThread={onThread} />
    </Providers>,
  );
  return onThread;
}

describe('comment card', () => {
  it('adds a reply from the signed-in person to the thread', async () => {
    const onThread = renderThread([]);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Reply' }), {
      target: { value: 'Looks good' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));

    await waitFor(() => expect(onThread).toHaveBeenCalledTimes(1));
    expect(onThread.mock.calls[0]![0]).toEqual([
      expect.objectContaining({
        authorId: 'u1',
        authorName: 'Owner',
        body: 'Looks good',
        mentions: [],
        editedAt: null,
      }),
    ]);
  });

  it('offers Edit only on replies written by the signed-in person', async () => {
    renderThread([
      reply({ id: 'mine' }),
      reply({ id: 'theirs', authorId: 'u2', authorName: 'Mia' }),
    ]);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(1));
  });
});
