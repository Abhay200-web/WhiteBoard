import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

let host: TestHost;
let owner: { token: string; workspaceId: string };

beforeEach(async () => {
  host = createTestHost();
  owner = await setupOwner(host);
});
afterEach(() => host.cleanup());

/** An installer as far as the Host can tell: the Windows Installer (OLE) signature, then bytes. */
const installer = (size = 4096) =>
  Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), randomBytes(size)]);

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/** Sends an installer as multipart/form-data, as the owner's browser does. */
function upload(token: string | undefined, version: string, content: Buffer) {
  const boundary = '----wbupdate';
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="setup.exe"\r\n` +
        'Content-Type: application/octet-stream\r\n\r\n',
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return host.app.inject({
    method: 'POST',
    url: `/host/update?version=${version}`,
    payload,
    headers: {
      ...(token ? bearer(token) : {}),
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
  });
}

describe('client updates', () => {
  it('offers nothing until the owner uploads an installer', async () => {
    expect((await host.app.inject({ method: 'GET', url: '/host/update' })).statusCode).toBe(404);
    expect((await host.app.inject({ method: 'GET', url: '/host/update/file' })).statusCode).toBe(
      404,
    );
  });

  it("keeps the owner's installer and offers it with its hash and size", async () => {
    const content = installer();
    const res = await upload(owner.token, '0.2.0', content);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      version: '0.2.0',
      sha256: sha256(content),
      size: content.length,
      fileName: 'Whiteboard-0.2.0.msi',
    });

    // Anyone can read the offer and download the installer, without signing in.
    const offer = await host.app.inject({ method: 'GET', url: '/host/update' });
    expect(offer.json()).toMatchObject({ version: '0.2.0', sha256: sha256(content) });
    const file = await host.app.inject({ method: 'GET', url: '/host/update/file' });
    expect(file.statusCode).toBe(200);
    expect(file.rawPayload.equals(content)).toBe(true);
    expect(file.headers['content-disposition']).toBe('attachment; filename="Whiteboard-0.2.0.msi"');
  });

  it('replaces the earlier installer, and removes its file', async () => {
    await upload(owner.token, '0.1.0', installer());
    const next = installer();
    await upload(owner.token, '0.2.0', next);
    const folder = path.join(host.dataDir, 'updates');
    expect(existsSync(path.join(folder, 'Whiteboard-0.1.0.msi'))).toBe(false);
    expect(existsSync(path.join(folder, 'Whiteboard-0.2.0.msi'))).toBe(true);
    const offer = await host.app.inject({ method: 'GET', url: '/host/update' });
    expect(offer.json()).toMatchObject({ version: '0.2.0', sha256: sha256(next) });
  });

  it('refuses a file that is not a Windows installer, and keeps the old one', async () => {
    const good = installer();
    await upload(owner.token, '0.1.0', good);
    const res = await upload(owner.token, '0.2.0', Buffer.from('MZ not an msi'));
    expect(res.statusCode).toBe(415);
    const offer = await host.app.inject({ method: 'GET', url: '/host/update' });
    expect(offer.json()).toMatchObject({ version: '0.1.0', sha256: sha256(good) });
  });

  it('needs a release version in the upload', async () => {
    const res = await upload(owner.token, 'latest', installer());
    expect(res.statusCode).toBe(400);
  });

  it('lets only the owner upload or remove an installer', async () => {
    for (const role of ['admin', 'member', 'guest'] as const) {
      const { token } = await seedUser(host.db, owner.workspaceId, role);
      expect((await upload(token, '0.2.0', installer())).statusCode, role).toBe(403);
      const removed = await host.app.inject({
        method: 'DELETE',
        url: '/host/update',
        headers: bearer(token),
      });
      expect(removed.statusCode, role).toBe(403);
    }
    expect((await upload(undefined, '0.2.0', installer())).statusCode).toBe(401);
  });

  it('removes the installer when the owner asks', async () => {
    await upload(owner.token, '0.2.0', installer());
    const removed = await host.app.inject({
      method: 'DELETE',
      url: '/host/update',
      headers: bearer(owner.token),
    });
    expect(removed.statusCode).toBe(204);
    expect((await host.app.inject({ method: 'GET', url: '/host/update' })).statusCode).toBe(404);
  });
});
