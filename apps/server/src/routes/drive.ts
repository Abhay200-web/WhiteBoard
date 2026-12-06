import type { DriveConnection, DriveItemList } from '@whiteboard/core';
import type { Db } from '@whiteboard/db';
import type { FastifyPluginAsync } from 'fastify';
import { Readable } from 'node:stream';

import { createDriveClient, DriveError, type DriveClient } from '../drive/api';
import { readDriveKey, removeDriveKey, saveDriveKey } from '../drive/key';
import { authenticate, requireRole, sendError } from '../plugins/auth';

/**
 * Google Drive as shared storage. The Host signs in as one service account, and the company
 * shares its folders with that account. The owner connects the key; staff and admins browse the
 * shared folders and see files. Freelancers (guests) do not see the company Drive.
 */
export const driveRoutes: FastifyPluginAsync<{ db: Db; dataDir: string }> = async (
  app,
  { db, dataDir },
) => {
  const owner = [authenticate(db), requireRole(['owner'])];
  const staff = [authenticate(db), requireRole(['owner', 'admin', 'member'])];

  // One client for the Host, so its access token is reused. Dropped when the key changes.
  let client: DriveClient | null = null;
  async function driveClient(): Promise<DriveClient | null> {
    if (client) return client;
    const key = await readDriveKey(dataDir);
    if (!key) return null;
    client = createDriveClient(key);
    return client;
  }
  const notConnected = (reply: Parameters<typeof sendError>[0]) =>
    sendError(reply, 409, 'not_connected', 'Google Drive is not connected yet');

  /** Turns a failed Google call into a reply. Anything unexpected is a generic 502. */
  function driveFailure(reply: Parameters<typeof sendError>[0], err: unknown) {
    if (err instanceof DriveError) return sendError(reply, err.status, 'drive_error', err.message);
    return sendError(reply, 502, 'drive_error', 'Google Drive could not be reached');
  }

  const connection = async (): Promise<DriveConnection> => {
    const key = await readDriveKey(dataDir);
    return { connected: key !== null, serviceAccountEmail: key?.client_email ?? null };
  };

  app.get('/host/drive', { preHandler: owner }, async () => connection());

  app.put('/host/drive/key', { preHandler: owner }, async (request, reply) => {
    const email = await saveDriveKey(dataDir, request.body);
    if (!email) {
      return sendError(reply, 400, 'invalid_request', 'That is not a Google service account key');
    }
    client = null;
    return connection();
  });

  app.delete('/host/drive/key', { preHandler: owner }, async () => {
    await removeDriveKey(dataDir);
    client = null;
    return connection();
  });

  /** Checks the key with Google: how many items are shared with the service account. */
  app.post('/host/drive/test', { preHandler: owner }, async (request, reply) => {
    const drive = await driveClient();
    if (!drive) return notConnected(reply);
    try {
      const items = await drive.listItems();
      return { sharedItems: items.length };
    } catch (err) {
      return driveFailure(reply, err);
    }
  });

  app.get('/drive/items', { preHandler: staff }, async (request, reply) => {
    const drive = await driveClient();
    if (!drive) return notConnected(reply);
    const { folderId } = request.query as { folderId?: string };
    try {
      const items = await drive.listItems(folderId || undefined);
      return { folderId: folderId ?? null, items } satisfies DriveItemList;
    } catch (err) {
      return driveFailure(reply, err);
    }
  });

  app.get('/drive/files/:id', { preHandler: staff }, async (request, reply) => {
    const drive = await driveClient();
    if (!drive) return notConnected(reply);
    try {
      return await drive.getItem((request.params as { id: string }).id);
    } catch (err) {
      return driveFailure(reply, err);
    }
  });

  app.get('/drive/files/:id/content', { preHandler: staff }, async (request, reply) => {
    const drive = await driveClient();
    if (!drive) return notConnected(reply);
    try {
      const { stream, contentType } = await drive.openContent(
        (request.params as { id: string }).id,
      );
      reply.header('content-type', contentType);
      reply.header('content-disposition', 'inline');
      reply.header('cache-control', 'private, no-store');
      return reply.send(Readable.fromWeb(stream as Parameters<typeof Readable.fromWeb>[0]));
    } catch (err) {
      return driveFailure(reply, err);
    }
  });
};
