import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { setToken } from '../../lib/api';
import { server } from '../../test/setup';
import { DrivePicker } from './DrivePicker';

const FOLDER = 'application/vnd.google-apps.folder';

const sharedRoot = {
  folderId: null,
  items: [{ id: 'folder9', name: 'Projects', mimeType: FOLDER, size: null, modifiedAt: null }],
};
const insideFolder = {
  folderId: 'folder9',
  items: [
    { id: 'f1', name: 'brief.pdf', mimeType: 'application/pdf', size: 1024, modifiedAt: null },
  ],
};

function renderPicker() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DrivePicker onPick={vi.fn()} onClose={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe('DrivePicker', () => {
  beforeEach(() => setToken('tok'));

  it('offers New folder and Upload only once a real folder is open', async () => {
    server.use(
      http.get('*/drive/items', ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.has('folderId') ? insideFolder : sharedRoot,
        ),
      ),
    );
    const user = userEvent.setup();
    renderPicker();
    expect(await screen.findByRole('button', { name: 'Projects' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New folder' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Projects' }));
    expect(await screen.findByText('brief.pdf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New folder' })).toBeInTheDocument();
    expect(screen.getByLabelText('Upload a file into this folder')).toBeInTheDocument();
  });

  it('creates a folder in the open folder and then lists it again', async () => {
    let created: unknown = null;
    server.use(
      http.get('*/drive/items', ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.has('folderId') ? insideFolder : sharedRoot,
        ),
      ),
      http.post('*/drive/folders', async ({ request }) => {
        created = await request.json();
        return HttpResponse.json(
          { id: 'n1', name: 'Week 1', mimeType: FOLDER, size: null, modifiedAt: null },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderPicker();
    await user.click(await screen.findByRole('button', { name: 'Projects' }));
    await user.click(await screen.findByRole('button', { name: 'New folder' }));
    await user.type(screen.getByLabelText('New folder name'), 'Week 1');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(created).toEqual({ parentId: 'folder9', name: 'Week 1' }));
    await waitFor(() => expect(screen.queryByLabelText('New folder name')).not.toBeInTheDocument());
  });
});
