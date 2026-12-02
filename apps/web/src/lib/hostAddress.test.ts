import type { HostInfo } from '@whiteboard/core';
import { describe, expect, it } from 'vitest';

import { fakeDesktop } from '../test/desktop';
import { secureAddress } from './hostAddress';

const FINGERPRINT = `sha256:${'a'.repeat(64)}`;
const info: HostInfo = {
  workspaceName: 'Studio',
  serverVersion: '0.1.0',
  setupDone: true,
  httpsPort: 47443,
  certFingerprint: FINGERPRINT,
};

describe('secureAddress', () => {
  it('keeps the address as typed in a browser, which has no pinning', async () => {
    expect(await secureAddress('http://192.168.1.5:47800', info)).toBe('http://192.168.1.5:47800');
  });

  it('pins the Host in the desktop app and keeps its HTTPS address', async () => {
    const bridge = fakeDesktop('client');
    expect(await secureAddress('http://192.168.1.5:47800', info)).toBe('https://192.168.1.5:47443');
    expect(bridge.pinHost).toHaveBeenCalledWith('https://192.168.1.5:47443', FINGERPRINT);
  });

  it('says why when the Host has a different certificate than the pinned one', async () => {
    fakeDesktop('client', {
      pinHost: async () => {
        throw 'The certificate of https://192.168.1.5:47443 has changed.';
      },
    });
    await expect(secureAddress('http://192.168.1.5:47800', info)).rejects.toThrow(
      'The certificate of https://192.168.1.5:47443 has changed.',
    );
  });

  it('does not pin when the Host runs without HTTPS', async () => {
    const bridge = fakeDesktop('client');
    const plain = { ...info, httpsPort: null, certFingerprint: null };
    expect(await secureAddress('http://192.168.1.5:47800', plain)).toBe('http://192.168.1.5:47800');
    expect(bridge.pinHost).not.toHaveBeenCalled();
  });
});
