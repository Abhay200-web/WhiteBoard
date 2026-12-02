// The Host's own certificate (spec §12): made once on first run, kept in the data folder, and
// pinned by the desktop apps through its public-key fingerprint. Browsers see it as untrusted.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import forge from 'node-forge';

export interface HostCertificate {
  /** PEM certificate. */
  cert: string;
  /** PEM private key. */
  key: string;
  /** `sha256:<hex>` of the public key, the value the desktop apps pin. */
  fingerprint: string;
}

/**
 * The fingerprint of a certificate's public key, not of the whole certificate, so a renewed
 * certificate with the same key still matches what the clients pinned.
 */
export function fingerprintOf(certPem: string): string {
  const cert = forge.pki.certificateFromPem(certPem);
  const spki = forge.asn1.toDer(forge.pki.publicKeyToAsn1(cert.publicKey)).getBytes();
  return `sha256:${createHash('sha256').update(Buffer.from(spki, 'binary')).digest('hex')}`;
}

/** A new self-signed certificate for the Host, valid for twenty years. */
export function createHostCertificate(): { cert: string; key: string } {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  // A positive serial number, as X.509 requires.
  cert.serialNumber = `01${randomBytes(15).toString('hex')}`;
  cert.validity.notBefore = new Date(Date.now() - 24 * 60 * 60 * 1000);
  cert.validity.notAfter = new Date(Date.now() + 20 * 365 * 24 * 60 * 60 * 1000);
  const subject = [{ name: 'commonName', value: 'Whiteboard Host' }];
  cert.setSubject(subject);
  cert.setIssuer(subject);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
    { name: 'extKeyUsage', serverAuth: true },
    {
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: 'localhost' },
        { type: 7, ip: '127.0.0.1' },
      ],
    },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return {
    cert: forge.pki.certificateToPem(cert),
    key: forge.pki.privateKeyToPem(keys.privateKey),
  };
}

/** Reads the Host's certificate from `dataDir/tls`, or makes it the first time. */
export function loadOrCreateHostCertificate(dataDir: string): HostCertificate {
  const dir = path.join(dataDir, 'tls');
  const certPath = path.join(dir, 'host-cert.pem');
  const keyPath = path.join(dir, 'host-key.pem');
  if (!existsSync(certPath) || !existsSync(keyPath)) {
    const made = createHostCertificate();
    mkdirSync(dir, { recursive: true });
    writeFileSync(certPath, made.cert);
    writeFileSync(keyPath, made.key, { mode: 0o600 });
  }
  const cert = readFileSync(certPath, 'utf8');
  return { cert, key: readFileSync(keyPath, 'utf8'), fingerprint: fingerprintOf(cert) };
}
