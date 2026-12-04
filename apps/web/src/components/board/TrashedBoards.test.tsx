import { QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { Providers } from '../../App';
import { setToken } from '../../lib/api';
import { mockHost, OWNER } from '../../test/render';
import { server } from '../../test/setup';
import { TrashedBoards } from './TrashedBoards';

const board = {
  id: 'b2',
  projectId: 'p1',
  title: 'Old ideas',
  isRoot: false,
  createdBy: 'u2',
  createdAt: 1,
  updatedAt: 1,
  trashedAt: Date.now(),
};

/** The panel section as a member of the studio with this role on the project sees it. */
function show(myRole: 'manager' | 'artist') {
  let trashed = [board];
  const restored: string[] = [];
  mockHost({}, { ...OWNER, id: 'u2', role: 'member' });
  server.use(
    http.get('*/projects/p1/boards/trash', () => HttpResponse.json(trashed)),
    http.get('*/projects/p1', () =>
      HttpResponse.json({
        id: 'p1',
        name: 'Brand',
        clientName: null,
        status: 'active',
        startDate: null,
        deadline: null,
        budget: null,
        color: null,
        coverFileId: null,
        coverX: 50,
        coverY: 50,
        createdBy: 'u2',
        createdAt: 1,
        memberCount: 1,
        myRole,
        brief: null,
        instructions: null,
        members: [],
      }),
    ),
    http.post('*/boards/b2/restore', () => {
      restored.push('b2');
      trashed = [];
      return HttpResponse.json({ ...board, trashedAt: null });
    }),
  );
  setToken('tok');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <Providers client={client}>
      <TrashedBoards projectId="p1" />
    </Providers>,
  );
  return restored;
}

describe('boards in the trash', () => {
  it('lets a manager restore one, after which the section goes', async () => {
    const restored = show('manager');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Restore board Old ideas' }));
    await expect.poll(() => screen.queryByText('Old ideas')).toBeNull();
    expect(restored).toEqual(['b2']);
  });

  it('lists them for an artist without offering to restore', async () => {
    show('artist');
    expect(await screen.findByText('Old ideas')).toBeInTheDocument();
    expect(screen.getByText('Deleted: Today')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Restore board/ })).not.toBeInTheDocument();
  });
});
