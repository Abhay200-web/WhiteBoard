import multipart from '@fastify/multipart';
import {
  driveCreateFolderSchema,
  type DriveConnection,
  type DriveItemList,
} from '@whiteboard/core';
import type { Db } from '@whiteboard/db';
import type { FastifyPluginAsync } from 'fastify';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  createDriveClient,
  DriveError,
  isDriveId,
  type DriveClient,
  type DriveItem,
} from '../drive/api';
import { readDriveKey, removeDriveKey, saveDriveKey } from '../drive/key';
import { authenticate, requireRole, sendError } from '../plugins/auth';
import { getMaxUploadBytes } from './files';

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
  // Uploads arrive as multipart, one file at a time (the same limits as the Host's file uploads).
  await app.register(multipart, { limits: { files: 1, fields: 0, parts: 2 } });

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

  app.post('/drive/folders', { preHandler: staff }, async (request, reply) => {
    const drive = await driveClient();
    if (!drive) return notConnected(reply);
    const parsed = driveCreateFolderSchema.safeParse(request.body);
    if (!parsed.success || !isDriveId(parsed.data.parentId)) {
      return sendError(reply, 400, 'invalid_request', 'Give a folder name and a valid folder');
    }
    try {
      const item = await drive.createFolder(parsed.data.parentId, parsed.data.name);
      return reply.code(201).send(item);
    } catch (err) {
      return driveFailure(reply, err);
    }
  });

  /**
   * Uploads one file into a Drive folder. The file is first saved to a temporary file on the
   * Host (so its size is known and the Host's upload limit applies), then sent to Google.
   */
  app.post('/drive/files', { preHandler: staff }, async (request, reply) => {
    const drive = await driveClient();
    if (!drive) return notConnected(reply);
    const { folderId } = request.query as { folderId?: string };
    if (!folderId || !isDriveId(folderId)) {
      return sendError(reply, 400, 'invalid_request', 'Choose a folder to upload into');
    }
    if (!request.isMultipart()) {
      return sendError(reply, 400, 'invalid_request', 'Send the file as multipart/form-data');
    }
    const maxBytes = getMaxUploadBytes(db);
    const part = await request.file({ limits: { fileSize: maxBytes } });
    if (!part) return sendError(reply, 400, 'invalid_request', 'No file was sent');

    const tmpDir = path.join(dataDir, 'tmp');
    await mkdir(tmpDir, { recursive: true });
    const tmp = path.join(tmpDir, randomUUID());
    const name = (part.filename || 'file').slice(0, 255);
    // The temporary copy is removed before the reply is sent, so nothing is left behind.
    let outcome: { item: DriveItem } | { tooLarge: true } | { error: unknown };
    try {
      await pipeline(part.file, createWriteStream(tmp));
      if (part.file.truncated) {
        outcome = { tooLarge: true };
      } else {
        const { size } = await stat(tmp);
        outcome = {
          item: await drive.uploadFile(
            folderId,
            name,
            part.mimetype || 'application/octet-stream',
            size,
            Readable.toWeb(createReadStream(tmp)) as ReadableStream<Uint8Array>,
          ),
        };
      }
    } catch (error) {
      outcome = { error };
    } finally {
      await rm(tmp, { force: true });
    }
    if ('error' in outcome) return driveFailure(reply, outcome.error);
    if ('tooLarge' in outcome) {
      return sendError(reply, 413, 'file_too_large', `Files can be at most ${maxBytes} bytes`);
    }
    return reply.code(201).send(outcome.item);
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
