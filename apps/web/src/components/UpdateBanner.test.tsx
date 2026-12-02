import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { setHostUrl } from '../lib/api';

import { mockHost, OWNER, renderApp } from '../test/render';
import { server } from '../test/setup';
import { fakeDesktop, LOCAL_HOST } from '../test/desktop';

const INSTALLER = new TextEncoder().encode('fake installer bytes');

async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The Host offers installer `0.2.0` with the hash of `bytes`. */
async function offerInstaller(bytes = INSTALLER, hash?: string) {
  const sha256 = hash ?? (await sha256Hex(bytes));
  server.use(
    http.get('*/host/update', () =>
      HttpResponse.json({
        version: '0.2.0',
        sha256,
        size: bytes.length,
        fileName: 'Whiteboard-0.2.0.msi',
        uploadedAt: 1,
      }),
    ),
    http.get('*/host/update/file', () => new HttpResponse(bytes)),
  );
  return sha256;
}

describe('update banner', () => {
  it('asks for an update when the Host runs another minor release', async () => {
    mockHost({ serverVersion: '0.2.0' }, OWNER);
    server.use(http.get('*/host/update', () => HttpResponse.json({}, { status: 404 })));
    renderApp('/', 'tok');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Update needed: this app is version 0.1.0 but the Host runs 0.2.0',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Reload the page. If the message stays, install the same version as the Host.',
    );
  });

  it("installs the Host's installer in the desktop app, after checking its hash", async () => {
    const bridge = fakeDesktop('client');
    setHostUrl(LOCAL_HOST);
    mockHost({ serverVersion: '0.2.0' }, OWNER);
    await offerInstaller();
    const user = userEvent.setup();
    renderApp('/', 'tok');

    await user.click(await screen.findByRole('button', { name: 'Install version 0.2.0' }));
    await waitFor(() =>
      expect(bridge.installUpdate).toHaveBeenCalledWith(
        expect.any(ArrayBuffer),
        '0.2.0',
        expect.any(String),
      ),
    );
    const [bytes] = vi.mocked(bridge.installUpdate).mock.calls[0]!;
    expect(new TextDecoder().decode(bytes as ArrayBuffer)).toBe('fake installer bytes');
  });

  it("does not install a download whose hash differs from the Host's", async () => {
    const bridge = fakeDesktop('client');
    setHostUrl(LOCAL_HOST);
    mockHost({ serverVersion: '0.2.0' }, OWNER);
    await offerInstaller(INSTALLER, 'f'.repeat(64));
    const user = userEvent.setup();
    renderApp('/', 'tok');

    await user.click(await screen.findByRole('button', { name: 'Install version 0.2.0' }));
    expect(
      await screen.findByText("The download does not match the Host's installer. Try again."),
    ).toBeInTheDocument();
    expect(bridge.installUpdate).not.toHaveBeenCalled();
  });

  it('gives a browser the download link instead of an install button', async () => {
    mockHost({ serverVersion: '0.2.0' }, OWNER);
    await offerInstaller();
    renderApp('/', 'tok');

    expect(
      await screen.findByRole('link', { name: 'Download version 0.2.0 from the Host' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Install version 0.2.0' })).not.toBeInTheDocument();
  });
});
