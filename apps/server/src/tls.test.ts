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

  it('pins the whole certificate: its fingerprint is the SHA-256 of the DER bytes', () => {
    const { cert, fingerprint } = loadOrCreateHostCertificate(freshDir());
    const der = new X509Certificate(cert).raw;
    expect(fingerprint).toBe(`sha256:${createHash('sha256').update(der).digest('hex')}`);
    expect(fingerprintOf(cert)).toBe(fingerprint);
  });

  it('serves the API over HTTPS with the pinned certificate, and reports the pin in /host/info', async () => {
    const pinned = loadOrCreateHostCertificate(freshDir());
    host = createTestHost({
      tls: { cert: pinned.cert, key: pinned.key },
      httpsPort: 47443,
    });
    await host.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = host.app.server.address() as AddressInfo;

    const der = await new Promise<Buffer>((resolve, reject) => {
      https
        .get({ host: '127.0.0.1', port, path: '/host/info', rejectUnauthorized: false }, (res) => {
          const shown = (res.socket as TLSSocket).getPeerCertificate().raw;
          res.resume();
          resolve(shown);
        })
        .on('error', reject);
    });
    expect(`sha256:${createHash('sha256').update(der).digest('hex')}`).toBe(pinned.fingerprint);

    const info = await host.app.inject({ method: 'GET', url: '/host/info' });
    expect(info.json()).toMatchObject({
      httpsPort: 47443,
      certFingerprint: pinned.fingerprint,
    });
  });
});
