import { RELEASE_VERSION } from '@whiteboard/core';
import type { Db } from '@whiteboard/db';
import multipart from '@fastify/multipart';
import type { FastifyPluginAsync } from 'fastify';

import { authenticate, badRequest, requireRole, sendError } from '../plugins/auth';
import {
  MAX_UPDATE_BYTES,
  openUpdate,
  readUpdate,
  removeUpdate,
  storeUpdate,
  UpdateTooLargeError,
} from '../updates/package';

/**
 * Client updates (C4.3). The owner uploads the Windows installer once; the Host then offers it to
 * its desktop apps. Reading the offer and the installer needs no sign-in: the desktop app checks
 * for an update before it signs in, and the installer is public anyway.
 */
export const updateRoutes: FastifyPluginAsync<{ db: Db; dataDir: string }> = async (
  app,
  { db, dataDir },
) => {
  const ownerOnly = [authenticate(db), requireRole(['owner'])];
  await app.register(multipart, { limits: { files: 1, fields: 0, parts: 1 } });

  app.get('/host/update', async (_request, reply) => {
    const manifest = readUpdate(dataDir);
    if (!manifest) return sendError(reply, 404, 'not_found', 'No update is published');
    return manifest;
  });

  app.get('/host/update/file', async (_request, reply) => {
    const manifest = readUpdate(dataDir);
    if (!manifest) return sendError(reply, 404, 'not_found', 'No update is published');
    reply.header('content-length', manifest.size);
    reply.header('content-disposition', `attachment; filename="${manifest.fileName}"`);
    reply.type('application/x-msi');
    return reply.send(openUpdate(dataDir, manifest));
  });

  /** The installer as the body of a multipart upload; `?version=` is the release it is. */
  app.post('/host/update', { preHandler: ownerOnly }, async (request, reply) => {
    const version = (request.query as { version?: string }).version ?? '';
    if (!RELEASE_VERSION.test(version)) {
      return badRequest(reply, 'Give the release version, for example ?version=0.1.1');
    }
    if (!request.isMultipart()) {
      return sendError(reply, 400, 'invalid_request', 'Send the installer as multipart/form-data');
    }
    const part = await request.file({ limits: { fileSize: MAX_UPDATE_BYTES } });
    if (!part) return badRequest(reply, 'No installer was sent');

    let manifest;
    try {
      manifest = await storeUpdate(dataDir, part.file, version);
    } catch (err) {
      if (err instanceof UpdateTooLargeError)
        return sendError(reply, 413, 'file_too_large', err.message);
      throw err;
    }
    if (!manifest) {
      return sendError(reply, 415, 'unsupported_file', 'Upload a Windows installer (.msi)');
    }
    return reply.code(201).send(manifest);
  });

  app.delete('/host/update', { preHandler: ownerOnly }, async (_request, reply) => {
    removeUpdate(dataDir);
    return reply.code(204).send();
  });
};
