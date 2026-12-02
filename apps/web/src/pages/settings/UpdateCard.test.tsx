import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { mockHost, OWNER, renderApp } from '../../test/render';
import { server } from '../../test/setup';

const PUBLISHED = {
  version: '0.1.0',
  sha256: 'a'.repeat(64),
  size: 45 * 1024 * 1024,
  fileName: 'Whiteboard-0.1.0.msi',
  uploadedAt: Date.UTC(2026, 11, 1),
};

/** The Host settings page for the owner, with backups and settings answered. */
function mockHostPage(update: 'none' | typeof PUBLISHED) {
  mockHost({}, OWNER);
  server.use(
    http.get('*/backups', () =>
      HttpResponse.json({
        backupDir: 'D:\\Backups',
        lastBackupAt: null,
        stale: false,
        freeBytes: 1024 ** 3,
        backups: [],
      }),
    ),
    http.get('*/host/settings', () =>
      HttpResponse.json({ backupDir: 'D:\\Backups', maxUploadBytes: 2 * 1024 ** 3 }),
    ),
    http.get('*/host/update', () =>
      update === 'none'
        ? HttpResponse.json(
            { error: 'not_found', message: 'No update is published' },
            { status: 404 },
          )
        : HttpResponse.json(update),
    ),
  );
}

describe('client update card', () => {
  it('says when no installer is published', async () => {
    mockHostPage('none');
    renderApp('/settings/host', 'tok');

    expect(await screen.findByText('No installer is published.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove the installer' })).not.toBeInTheDocument();
  });

  it('shows the published version, and publishes a new installer with its release version', async () => {
    mockHostPage('none');
    let sent: { url: string; type: string | null } | null = null;
    server.use(
      http.post('*/host/update', ({ request }) => {
        sent = { url: request.url, type: request.headers.get('content-type') };
        return HttpResponse.json(
          { ...PUBLISHED, version: '0.2.0', fileName: 'Whiteboard-0.2.0.msi' },
          { status: 201 },
        );
      }),
    );
    const user = userEvent.setup();
    renderApp('/settings/host', 'tok');

    await screen.findByText('No installer is published.');
    await user.type(screen.getByLabelText(/Release version/), '0.2.0');
    const file = new File(['msi bytes'], 'Whiteboard_0.2.0_x64_en-US.msi', {
      type: 'application/x-msi',
    });
    await user.upload(screen.getByLabelText('Installer (.msi)'), file);
    await user.click(screen.getByRole('button', { name: 'Publish installer' }));

    expect(await screen.findByText(/Published: version/)).toHaveTextContent('version 0.2.0');
    expect(sent).not.toBeNull();
    expect(sent!.url).toContain('/host/update?version=0.2.0');
    expect(sent!.type).toMatch(/^multipart\/form-data/);
  });

  it('shows the Host refusing a file that is not an installer', async () => {
    mockHostPage('none');
    server.use(
      http.post('*/host/update', () =>
        HttpResponse.json(
          { error: 'unsupported_file', message: 'Upload a Windows installer (.msi)' },
          { status: 415 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderApp('/settings/host', 'tok');

    await screen.findByText('No installer is published.');
    await user.type(screen.getByLabelText(/Release version/), '0.2.0');
    await user.upload(
      screen.getByLabelText('Installer (.msi)'),
      new File(['text'], 'notes.msi', { type: 'application/x-msi' }),
    );
    await user.click(screen.getByRole('button', { name: 'Publish installer' }));

    expect(await screen.findByText('Upload a Windows installer (.msi)')).toBeInTheDocument();
  });

  it('removes the published installer', async () => {
    mockHostPage(PUBLISHED);
    let removed = false;
    server.use(
      http.delete('*/host/update', () => {
        removed = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp('/settings/host', 'tok');

    await user.click(await screen.findByRole('button', { name: 'Remove the installer' }));
    await waitFor(() => expect(removed).toBe(true));
    expect(await screen.findByText('No installer is published.')).toBeInTheDocument();
  });
});
