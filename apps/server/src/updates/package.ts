// The installer the Host serves to its desktop apps (C4.3). One package at a time: uploading a new
// one replaces the old. The file name is chosen here, never taken from the upload.
import { createHash, randomBytes } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { updateManifestSchema, type UpdateManifest } from '@whiteboard/core';

/** The current installer is about 45 MB; this leaves room for growth. */
export const MAX_UPDATE_BYTES = 500 * 1024 * 1024;

/** Windows Installer packages (.msi) are OLE compound files and start with this signature. */
const MSI_SIGNATURE = Buffer.from('d0cf11e0a1b11ae1', 'hex');

const folder = (dataDir: string) => path.join(dataDir, 'updates');
const manifestPath = (dataDir: string) => path.join(folder(dataDir), 'manifest.json');

/** The package the Host offers, or `null` when none was uploaded. */
export function readUpdate(dataDir: string): UpdateManifest | null {
  try {
    const parsed = updateManifestSchema.safeParse(
      JSON.parse(readFileSync(manifestPath(dataDir), 'utf8')),
    );
    return parsed.success && existsSync(path.join(folder(dataDir), parsed.data.fileName))
      ? parsed.data
      : null;
  } catch {
    return null;
  }
}

export class UpdateTooLargeError extends Error {
  constructor() {
    super(`An installer can be at most ${MAX_UPDATE_BYTES} bytes`);
  }
}

/** A read stream of the package, for a download. */
export function openUpdate(dataDir: string, manifest: UpdateManifest) {
  return createReadStream(path.join(folder(dataDir), manifest.fileName));
}

/**
 * Stores the installer `source` as the package for `version`, replacing any earlier one. Returns
 * `null` when the data is not a Windows installer, and throws `UpdateTooLargeError` when the
 * upload went over `MAX_UPDATE_BYTES`. Either way nothing is kept and the old package stays.
 */
export async function storeUpdate(
  dataDir: string,
  source: Readable,
  version: string,
  now = Date.now(),
): Promise<UpdateManifest | null> {
  mkdirSync(folder(dataDir), { recursive: true });
  const temp = path.join(folder(dataDir), `incoming-${randomBytes(8).toString('hex')}.part`);
  const hash = createHash('sha256');
  let size = 0;
  let head = Buffer.alloc(0);
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (head.length < MSI_SIGNATURE.length)
        head = Buffer.concat([head, chunk]).subarray(0, MSI_SIGNATURE.length);
      size += chunk.length;
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(source, meter, createWriteStream(temp));
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
  if ((source as Readable & { truncated?: boolean }).truncated) {
    rmSync(temp, { force: true });
    throw new UpdateTooLargeError();
  }
  if (!head.equals(MSI_SIGNATURE)) {
    rmSync(temp, { force: true });
    return null;
  }

  // The new package replaces the old one only once it is complete.
  const fileName = `Whiteboard-${version}.msi`;
  renameSync(temp, path.join(folder(dataDir), fileName));
  for (const name of readdirSync(folder(dataDir))) {
    if (name.endsWith('.msi') && name !== fileName)
      rmSync(path.join(folder(dataDir), name), { force: true });
  }
  const manifest: UpdateManifest = {
    version,
    sha256: hash.digest('hex'),
    size,
    fileName,
    uploadedAt: now,
  };
  writeFileSync(manifestPath(dataDir), JSON.stringify(manifest, null, 2));
  return manifest;
}

/** Removes the package, its manifest and any part of an upload that did not finish. */
export function removeUpdate(dataDir: string): void {
  if (!existsSync(folder(dataDir))) return;
  for (const name of readdirSync(folder(dataDir))) {
    if (name.endsWith('.msi') || name.endsWith('.part') || name === 'manifest.json') {
      rmSync(path.join(folder(dataDir), name), { force: true });
    }
  }
}
