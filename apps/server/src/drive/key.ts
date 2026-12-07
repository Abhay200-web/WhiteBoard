import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { driveKeySchema, type DriveKey } from '@whiteboard/core';

/** The key lives in the Host's data folder, never in the database and never sent to a browser. */
const keyFile = (dataDir: string) => path.join(dataDir, 'google', 'service-account.json');

/** The key the Host uses, or null when no key has been saved. */
export async function readDriveKey(dataDir: string): Promise<DriveKey | null> {
  try {
    return driveKeySchema.parse(JSON.parse(await readFile(keyFile(dataDir), 'utf8')));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/** Checks a pasted key and saves it. Returns the account email to share folders with. */
export async function saveDriveKey(dataDir: string, raw: unknown): Promise<string | null> {
  const parsed = driveKeySchema.safeParse(raw);
  if (!parsed.success) return null;
  const file = keyFile(dataDir);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(parsed.data), { mode: 0o600 });
  return parsed.data.client_email;
}

export async function removeDriveKey(dataDir: string): Promise<void> {
  await rm(keyFile(dataDir), { force: true });
}
