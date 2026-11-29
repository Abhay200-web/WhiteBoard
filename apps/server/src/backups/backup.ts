import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  statfs,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';

import { hostSettings, type Db } from '@whiteboard/db';
import { eq } from 'drizzle-orm';

import { filesRoot } from '../files/storage';

export type BackupKind = 'daily' | 'manual' | 'pre-migration';

/** `manifest.json` inside every finished backup folder. */
export interface BackupManifest {
  name: string;
  kind: BackupKind;
  createdAt: number;
  serverVersion: string;
  /** Only set once every file is in place; folders without it are ignored. */
  complete: true;
}

export const DB_FILE = 'whiteboard.db';
export const MANIFEST = 'manifest.json';
/** Lists, inside a backup folder, the uploaded files (relative paths) that backup needs. */
export const FILE_LIST = 'files.json';
/**
 * Shared by all backups in the backup folder: every uploaded file is copied here once, so a
 * backup only copies what is new. Files are never changed after upload, so a file that is
 * already here is not copied again.
 */
export const FILES_STORE = 'files-store';
const BACKUP_DIR_SETTING = 'backupDir';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** A daily backup is overdue after this long without any successful backup. */
export const STALE_AFTER_MS = 36 * HOUR;

export function getBackupDir(db: Db, dataDir: string): string {
  const row = db.select().from(hostSettings).where(eq(hostSettings.key, BACKUP_DIR_SETTING)).get();
  return typeof row?.value === 'string' && row.value ? row.value : path.join(dataDir, 'backups');
}

/** Relative paths of the uploaded files, without half-uploaded temp files. */
async function listUploads(root: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(root, { recursive: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []; // no uploads yet
    throw err;
  }
  const out: string[] = [];
  for (const entry of entries) {
    const rel = entry.split(path.sep).join('/');
    if (rel === 'tmp' || rel.startsWith('tmp/')) continue;
    if ((await stat(path.join(root, entry))).isFile()) out.push(rel);
  }
  return out;
}

/** Copies any upload the store does not have yet. */
async function addToStore(root: string, store: string, rels: string[]): Promise<void> {
  for (const rel of rels) {
    const dest = path.join(store, rel);
    const size = (await stat(path.join(root, rel))).size;
    if ((await stat(dest).catch(() => null))?.size === size) continue;
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(path.join(root, rel), dest);
  }
}

function stamp(date: Date): string {
  // 2026-11-13T09-30-00-123Z: sortable and valid in Windows folder names.
  return date.toISOString().replace(/[:.]/g, '-');
}

/**
 * Writes one backup: a consistent copy of the SQLite file (SQLite's online backup, safe while the
 * Host runs), the uploaded files (copied into the shared store only if it lacks them, and listed
 * in `files.json`), and a manifest. It is built in a `.partial` folder and renamed at the end, so
 * an interrupted backup is never mistaken for a good one.
 */
export function createBackup(
  db: Db,
  dataDir: string,
  backupDir: string,
  opts: { kind: BackupKind; serverVersion: string; now?: Date },
): Promise<BackupManifest> {
  return serialized(() => writeBackup(db, dataDir, backupDir, opts));
}

/** Backups and pruning share the store, so they run one at a time. */
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function writeBackup(
  db: Db,
  dataDir: string,
  backupDir: string,
  opts: { kind: BackupKind; serverVersion: string; now?: Date },
): Promise<BackupManifest> {
  const now = opts.now ?? new Date();
  const name = `${stamp(now)}-${opts.kind}`;
  const partial = path.join(backupDir, `${name}.partial`);
  await mkdir(backupDir, { recursive: true });
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial);
  try {
    await db.$client.backup(path.join(partial, DB_FILE));
    const root = filesRoot(dataDir);
    const uploads = await listUploads(root);
    await addToStore(root, path.join(backupDir, FILES_STORE), uploads);
    await writeFile(path.join(partial, FILE_LIST), JSON.stringify(uploads));
    const manifest: BackupManifest = {
      name,
      kind: opts.kind,
      createdAt: now.getTime(),
      serverVersion: opts.serverVersion,
      complete: true,
    };
    await writeFile(path.join(partial, MANIFEST), JSON.stringify(manifest, null, 2));
    await rename(partial, path.join(backupDir, name));
    return manifest;
  } catch (err) {
    await rm(partial, { recursive: true, force: true });
    throw err;
  }
}

/** Finished backups, newest first. Partial or unreadable folders are ignored. */
export async function listBackups(backupDir: string): Promise<BackupManifest[]> {
  let entries: string[];
  try {
    entries = await readdir(backupDir);
  } catch {
    return [];
  }
  const out: BackupManifest[] = [];
  for (const entry of entries) {
    if (entry.endsWith('.partial')) continue;
    try {
      const manifest = JSON.parse(
        await readFile(path.join(backupDir, entry, MANIFEST), 'utf8'),
      ) as BackupManifest;
      if (manifest.complete === true && manifest.name === entry) out.push(manifest);
    } catch {
      // not one of ours
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

/** ISO week key like `2026-W46` (weeks start on Monday, UTC). */
function weekKey(ms: number): string {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3),
  );
  const week1 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((thursday.getTime() - week1.getTime()) / DAY - 3 + ((week1.getUTCDay() + 6) % 7)) / 7,
    );
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export const KEEP_DAILY = 7;
export const KEEP_WEEKLY = 4;
const KEEP_PRE_MIGRATION_MS = 30 * DAY;

/** Which backups the retention policy keeps. Pure, so it is easy to test. */
export function selectBackupsToKeep(backups: readonly BackupManifest[], now: Date): Set<string> {
  const keep = new Set<string>();
  const newestFirst = [...backups].sort((a, b) => b.createdAt - a.createdAt);
  // The newest backup is never deleted, whatever its age.
  if (newestFirst[0]) keep.add(newestFirst[0].name);

  const days = new Set<string>();
  const weeks = new Set<string>();
  for (const b of newestFirst) {
    // Safety copies taken before an update stay for a month.
    if (b.kind === 'pre-migration' && now.getTime() - b.createdAt < KEEP_PRE_MIGRATION_MS) {
      keep.add(b.name);
    }
    const day = new Date(b.createdAt).toISOString().slice(0, 10);
    if (days.size < KEEP_DAILY && !days.has(day)) {
      days.add(day);
      keep.add(b.name);
      continue;
    }
    const week = weekKey(b.createdAt);
    // Weekly keepers are the newest backup of each week older than the daily window.
    if (!days.has(day) && weeks.size < KEEP_WEEKLY && !weeks.has(week)) {
      weeks.add(week);
      keep.add(b.name);
    }
  }
  return keep;
}

/** Deletes backups the policy no longer keeps, then store files no kept backup lists. */
export function pruneBackups(backupDir: string, now = new Date()): Promise<string[]> {
  return serialized(() => prune(backupDir, now));
}

async function prune(backupDir: string, now: Date): Promise<string[]> {
  const backups = await listBackups(backupDir);
  const keep = selectBackupsToKeep(backups, now);
  const removed: string[] = [];
  for (const b of backups) {
    if (keep.has(b.name)) continue;
    await rm(path.join(backupDir, b.name), { recursive: true, force: true });
    removed.push(b.name);
  }
  const needed = new Set<string>();
  for (const b of backups) {
    if (!keep.has(b.name)) continue;
    for (const rel of await readFileList(path.join(backupDir, b.name))) needed.add(rel);
  }
  const store = path.join(backupDir, FILES_STORE);
  for (const rel of await listUploads(store)) {
    if (!needed.has(rel)) await rm(path.join(store, rel), { force: true });
  }
  return removed;
}

/** The uploads a backup folder lists. Backups made before the shared store have none. */
export async function readFileList(folder: string): Promise<string[]> {
  try {
    return JSON.parse(await readFile(path.join(folder, FILE_LIST), 'utf8')) as string[];
  } catch {
    return [];
  }
}

export interface BackupStatus {
  backupDir: string;
  lastBackupAt: number | null;
  /** True when there is no backup yet, or the last one is older than 36 hours. */
  stale: boolean;
  /** Free space on the drive holding the backup folder (`null` if it cannot be read). */
  freeBytes: number | null;
  backups: BackupManifest[];
}

export async function getBackupStatus(
  db: Db,
  dataDir: string,
  now = new Date(),
): Promise<BackupStatus> {
  const backupDir = getBackupDir(db, dataDir);
  const backups = await listBackups(backupDir);
  const lastBackupAt = backups[0]?.createdAt ?? null;
  let freeBytes: number | null = null;
  try {
    await mkdir(backupDir, { recursive: true });
    const fs = await statfs(backupDir);
    freeBytes = Number(fs.bavail) * Number(fs.bsize);
  } catch {
    // unreadable drive: the UI shows "unknown"
  }
  return {
    backupDir,
    lastBackupAt,
    stale: lastBackupAt === null || now.getTime() - lastBackupAt > STALE_AFTER_MS,
    freeBytes,
    backups,
  };
}
