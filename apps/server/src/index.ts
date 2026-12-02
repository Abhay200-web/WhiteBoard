// Host server entry point: open the database, run migrations, listen on the LAN (spec §7.9).
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

import { migrateDatabase, openDatabase, pendingMigrationCount } from '@whiteboard/db';

import { buildApp } from './app';
import { createBackup, getBackupDir } from './backups/backup';
import { loadConfig } from './config';
import { announceHost } from './discovery';
import { EventHub } from './events/hub';
import { backupJob } from './jobs/backup';
import { dailySummaryJob } from './jobs/dailySummary';
import { deadlinesJob } from './jobs/deadlines';
import { guestExpiryJob } from './jobs/guest-expiry';
import { startScheduler } from './scheduler';
import { loadOrCreateHostCertificate } from './tls';
import { SERVER_VERSION } from './version';

const config = loadConfig();
mkdirSync(config.dataDir, { recursive: true });

const { db, close } = openDatabase(path.join(config.dataDir, 'whiteboard.db'));

// An update that changes the database schema first takes a safety backup, so a bad migration
// can be undone with `restore`.
if ((pendingMigrationCount(db) ?? 0) > 0) {
  await createBackup(db, config.dataDir, getBackupDir(db, config.dataDir), {
    kind: 'pre-migration',
    serverVersion: SERVER_VERSION,
  });
}
migrateDatabase(db);

// One hub for the routes and the scheduled jobs, so both can reach the people who are connected.
const hub = new EventHub();
// HTTPS for the desktop apps (they pin this certificate); plain HTTP stays for browsers. Both
// reach the same app, so they share one database, one hub and the same live boards.
const tls = config.httpsPort > 0 ? loadOrCreateHostCertificate(config.dataDir) : undefined;
const app = buildApp({
  db,
  dataDir: config.dataDir,
  logger: true,
  hub,
  authRateLimit: { max: config.authRateMax, timeWindow: '1 minute' },
  tls,
  httpsPort: config.httpsPort,
});

const plain = createServer();
if (tls) {
  plain.on('request', (req, res) => app.server.emit('request', req, res));
  plain.on('upgrade', (req, socket, head) => app.server.emit('upgrade', req, socket, head));
  await app.listen({ host: config.host, port: config.httpsPort });
  await new Promise<void>((resolve, reject) => {
    plain.once('error', reject);
    plain.listen(config.port, config.host, resolve);
  });
} else {
  await app.listen({ host: config.host, port: config.port });
}

const stopScheduler = startScheduler(
  db,
  [
    guestExpiryJob(hub),
    deadlinesJob(hub),
    dailySummaryJob(hub),
    backupJob(config.dataDir, SERVER_VERSION),
  ],
  {
    onError: (err) => app.log.error(err, 'scheduler failed'),
  },
);

// Only announce when other PCs can actually reach this Host.
const localOnly = config.host === '127.0.0.1' || config.host === 'localhost';
const stopAnnouncing = localOnly
  ? () => undefined
  : announceHost({ port: config.port, version: SERVER_VERSION }, (err) =>
      app.log.warn(err, 'mDNS announce failed (clients can still connect by IP)'),
    );

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopScheduler();
    stopAnnouncing();
    plain.close();
    void app.close().finally(() => {
      close();
      process.exit(0);
    });
  });
}
