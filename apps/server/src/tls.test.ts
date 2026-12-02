import { createHash, X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createTestHost, type TestHost } from './test-helpers';
import { fingerprintOf, loadOrCreateHostCertificate } from './tls';

let dirs: string[] = [];
let host: TestHost | undefined;

afterEach(async () => {
  await host?.cleanup();
  host = undefined;
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

const freshDir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'wb-tls-'));
  dirs.push(dir);
  return dir;
};

describe('the Host certificate', () => {
  it('is made once, then read back with the same fingerprint', () => {
    const dir = freshDir();
    const first = loadOrCreateHostCertificate(dir);
    const second = loadOrCreateHostCertificate(dir);
    expect(second).toEqual(first);
    expect(first.fingerprint).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(first.cert).toContain('BEGIN CERTIFICATE');
    expect(first.key).toContain('PRIVATE KEY');
  });

  it('pins the public key, so the fingerprint is the same as Node reads it', () => {
    const { cert, fingerprint } = loadOrCreateHostCertificate(freshDir());
    const spki = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
    expect(fingerprint).toBe(`sha256:${createHash('sha256').update(spki).digest('hex')}`);
    expect(fingerprintOf(cert)).toBe(fingerprint);
  });

  it('serves the API over HTTPS, and the certificate it shows is the pinned one', async () => {
    const pinned = loadOrCreateHostCertificate(freshDir());
    host = createTestHost({ tls: { cert: pinned.cert, key: pinned.key } });
    await host.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = host.app.server.address() as AddressInfo;

    const shownKey = await new Promise<Buffer>((resolve, reject) => {
      https
        .get({ host: '127.0.0.1', port, path: '/host/info', rejectUnauthorized: false }, (res) => {
          const der = (res.socket as TLSSocket).getPeerCertificate().raw;
          res.resume();
          resolve(new X509Certificate(der).publicKey.export({ type: 'spki', format: 'der' }));
        })
        .on('error', reject);
    });
    expect(`sha256:${createHash('sha256').update(shownKey).digest('hex')}`).toBe(
      pinned.fingerprint,
    );
  });
});
