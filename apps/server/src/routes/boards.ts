import { randomUUID } from 'node:crypto';

import {
  BOARD_ITEM_SIZE,
  boardDetailSchema,
  boardListSchema,
  commentRequestSchema,
  linkPreviewRequestSchema,
  linkPreviewSchema,
  moveCardRequestSchema,
  boardSchema,
  applyBoardTemplateRequestSchema,
  createBoardRequestSchema,
  updateBoardRequestSchema,
  type Board,
} from '@whiteboard/core';
import { boardItems, boards, projects, type Db } from '@whiteboard/db';
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';

import { findViewableBoard, type BoardRow } from '../boards/tree';
import { LinkPreviewError, linkPicturePath, previewLink } from '../boards/linkPreview';
import { moveCardToInbox } from '../boards/moveCard';
import {
  documentDocx,
  documentMarkdown,
  findDocumentCard,
  storedBoardDoc,
} from '../boards/documents';
import { findTemplateCards, replaceCards, seedBoard } from '../boards/templates';
import type { EventHub } from '../events/hub';
import { fileExists, openRead } from '../files/storage';
import { contentDisposition } from './files';
import type { ChangeBoard } from '../realtime/collab';
import { authenticate, badRequest, requireRole, sendError, ALL_ROLES } from '../plugins/auth';
import { canManageProject, canViewProject } from '../projects/access';
import { excerpt, notify } from '../projects/notify';
import { taskAccess } from '../projects/taskAccess';

export const boardRoutes: FastifyPluginAsync<{
  db: Db;
  dataDir: string;
  hub: EventHub;
  changeBoard: ChangeBoard;
}> = async (app, { db, dataDir, hub, changeBoard }) => {
  const signedIn = [authenticate(db), requireRole(ALL_ROLES)];

  function summary(row: BoardRow): Board {
    return boardSchema.parse({
      id: row.id,
      projectId: row.projectId,
      title: row.title,
      isRoot: row.isRoot,
      createdBy: row.createdBy,
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
      trashedAt: row.trashedAt?.getTime() ?? null,
    });
  }

  function itemsOf(boardId: string) {
    return db
      .select({ item: boardItems, child: boards })
      .from(boardItems)
      .innerJoin(boards, eq(boards.id, boardItems.childBoardId))
      .where(and(eq(boardItems.boardId, boardId), isNull(boards.trashedAt)))
      .all()
      .map(({ item, child }) => ({
        id: item.id,
        kind: item.kind,
        childBoardId: item.childBoardId,
        title: child.title,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
      }));
  }

  function detail(chain: BoardRow[]) {
    const row = chain[chain.length - 1]!;
    return boardDetailSchema.parse({
      ...summary(row),
      breadcrumbs: chain.map((b) => ({ id: b.id, title: b.title })),
      items: itemsOf(row.id),
    });
  }

  /** Loads a board the caller may view, or replies 404 (see `findViewableBoard`). */
  function loadBoard(
    request: FastifyRequest,
    reply: FastifyReply,
    { includeTrashed = false }: { includeTrashed?: boolean } = {},
  ): { row: BoardRow; chain: BoardRow[] } | null {
    const { id } = request.params as { id: string };
    const loaded = findViewableBoard(db, request.auth!, id, { includeTrashed });
    if (!loaded) {
      void sendError(reply, 404, 'not_found', 'Board not found');
      return null;
    }
    return loaded;
  }

  /** Trash and restore are for project managers and admins, not every viewer. */
  function requireManager(request: FastifyRequest, reply: FastifyReply, projectId: string) {
    if (canManageProject(db, request.auth!, projectId)) return true;
    void sendError(reply, 403, 'forbidden', 'Only a project manager can do this');
    return false;
  }

  /**
   * The trashed boards that can be restored now: one nested in another trashed board waits until
   * that one is back.
   */
  function restorable(projectId: string, trashed: BoardRow[]) {
    const links = db
      .select({ child: boardItems.childBoardId, parent: boards.id, trashedAt: boards.trashedAt })
      .from(boardItems)
      .innerJoin(boards, eq(boards.id, boardItems.boardId))
      .where(eq(boards.projectId, projectId))
      .all();
    const parents = new Map(links.map((link) => [link.child, link]));
    return trashed.filter((row) => {
      for (let up = parents.get(row.id); up; up = parents.get(up.parent)) {
        if (up.trashedAt) return false;
      }
      return true;
    });
  }

  // The root board is created on the first visit to the project, so no project is left without one.
  app.get('/projects/:id/boards/root', { preHandler: signedIn }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const project = db.select().from(projects).where(eq(projects.id, id)).get();
    if (!project || !canViewProject(db, request.auth!, project.id)) {
      return sendError(reply, 404, 'not_found', 'Project not found');
    }
    const now = new Date();
    // The unique index on root boards makes a race between two first visits harmless.
    db.insert(boards)
      .values({
        id: randomUUID(),
        projectId: project.id,
        title: project.name,
        isRoot: true,
        createdBy: request.auth!.user.id,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .run();
    const root = db
      .select()
      .from(boards)
      .where(and(eq(boards.projectId, project.id), eq(boards.isRoot, true)))
      .get()!;
    return detail([root]);
  });

  app.get('/projects/:id/boards/trash', { preHandler: signedIn }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!canViewProject(db, request.auth!, id)) {
      return sendError(reply, 404, 'not_found', 'Project not found');
    }
    const rows = db
      .select()
      .from(boards)
      .where(and(eq(boards.projectId, id), eq(boards.isRoot, false), isNotNull(boards.trashedAt)))
      .orderBy(desc(boards.trashedAt))
      .all();
    return boardListSchema.parse(restorable(id, rows).map(summary));
  });

  app.get('/boards/:id', { preHandler: signedIn }, async (request, reply) => {
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    return detail(loaded.chain);
  });

  // A comment card's replies live in the board itself, so the server only tells the people
  // @-mentioned in a new reply. Anyone who can view the board may do this; the mentioned people
  // are checked to be on the board's project.
  app.post('/boards/:id/mentions', { preHandler: signedIn }, async (request, reply) => {
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    const parsed = commentRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const { row } = loaded;
    const mentions = taskAccess(db).currentProjectMembers(row.projectId, parsed.data.mentionIds);
    if (mentions.length > 0) {
      db.transaction((tx) => {
        notify(tx, hub, {
          to: mentions,
          actorId: request.auth!.user.id,
          kind: 'board_mentioned',
          projectId: row.projectId,
          boardId: row.id,
          detail: excerpt(parsed.data.body),
        });
      });
    }
    return reply.code(204).send();
  });

  app.post('/boards/:id/boards', { preHandler: signedIn }, async (request, reply) => {
    const parsed = createBoardRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    const parent = loaded.row;
    const { templateId } = parsed.data;
    const startCards = templateId ? findTemplateCards(db, request.auth!, templateId) : [];
    if (!startCards) return sendError(reply, 404, 'not_found', 'Template not found');

    const now = new Date();
    const child = {
      id: randomUUID(),
      projectId: parent.projectId,
      title: parsed.data.title,
      isRoot: false,
      createdBy: request.auth!.user.id,
      createdAt: now,
      updatedAt: now,
    };
    db.transaction((tx) => {
      tx.insert(boards).values(child).run();
      tx.insert(boardItems)
        .values({
          id: randomUUID(),
          boardId: parent.id,
          kind: 'board',
          childBoardId: child.id,
          x: parsed.data.x,
          y: parsed.data.y,
          width: BOARD_ITEM_SIZE.width,
          height: BOARD_ITEM_SIZE.height,
        })
        .run();
    });
    seedBoard(db, child.id, startCards);
    const row = db.select().from(boards).where(eq(boards.id, child.id)).get()!;
    return reply.code(201).send(summary(row));
  });

  /**
   * One document card as Markdown or Word, read from the stored board. Only people who can see
   * the board get it.
   */
  app.get(
    '/boards/:id/documents/:cardId/export',
    { preHandler: signedIn },
    async (request, reply) => {
      const { cardId } = request.params as { id: string; cardId: string };
      const { format } = request.query as { format?: string };
      if (format !== 'markdown' && format !== 'docx') {
        return badRequest(reply, 'format must be markdown or docx');
      }
      const loaded = loadBoard(request, reply);
      if (!loaded) return;
      const card = findDocumentCard(storedBoardDoc(db, loaded.row.id), cardId);
      if (!card) return sendError(reply, 404, 'not_found', 'Document not found');
      const name = `${card.title || 'Untitled document'}`;
      if (format === 'markdown') {
        return reply
          .header('content-type', 'text/markdown; charset=utf-8')
          .header('content-disposition', contentDisposition('attachment', `${name}.md`))
          .send(documentMarkdown(card.title, card.text));
      }
      return reply
        .header(
          'content-type',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
        .header('content-disposition', contentDisposition('attachment', `${name}.docx`))
        .send(await documentDocx(card.title, card.text));
    },
  );

  /** Puts a template's cards in place of this board's cards; child boards stay as they are. */
  app.post('/boards/:id/apply-template', { preHandler: signedIn }, async (request, reply) => {
    const parsed = applyBoardTemplateRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    const cards = findTemplateCards(db, request.auth!, parsed.data.templateId);
    if (!cards) return sendError(reply, 404, 'not_found', 'Template not found');
    await changeBoard(loaded.row.id, (doc) => replaceCards(doc, cards));
    return reply.code(204).send();
  });

  /** Moves a card into the Unsorted inbox of a child board, or of the board above. */
  app.post('/boards/:id/cards/:cardId/move', { preHandler: signedIn }, async (request, reply) => {
    const parsed = moveCardRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    const { cardId } = request.params as { cardId: string };
    const target = findViewableBoard(db, request.auth!, parsed.data.boardId);
    const isNextTo =
      target &&
      (target.chain.at(-2)?.id === loaded.row.id || loaded.chain.at(-2)?.id === target.row.id);
    if (!isNextTo) return sendError(reply, 404, 'not_found', 'Board not found');
    if (!(await moveCardToInbox(changeBoard, loaded.row.id, target.row.id, cardId))) {
      return sendError(reply, 404, 'not_found', 'Card not found');
    }
    return reply.code(204).send();
  });

  app.patch('/boards/:id', { preHandler: signedIn }, async (request, reply) => {
    const parsed = updateBoardRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    db.update(boards)
      .set({ title: parsed.data.title, updatedAt: new Date() })
      .where(eq(boards.id, loaded.row.id))
      .run();
    return summary(db.select().from(boards).where(eq(boards.id, loaded.row.id)).get()!);
  });

  // A link card's title, description and picture. The Host fetches the page, never the browser.
  app.post('/boards/:id/link-preview', { preHandler: signedIn }, async (request, reply) => {
    const parsed = linkPreviewRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    if (!loadBoard(request, reply)) return;
    try {
      return linkPreviewSchema.parse(await previewLink(parsed.data.url, dataDir));
    } catch (err) {
      if (err instanceof LinkPreviewError) {
        return sendError(reply, 422, 'link_preview_failed', err.message);
      }
      throw err;
    }
  });

  // A link card's picture. Pictures come from public pages, so anyone who can see a board may
  // read any of them; the key is checked so it cannot name another file.
  app.get('/boards/:id/link-pictures/:key', { preHandler: signedIn }, async (request, reply) => {
    if (!loadBoard(request, reply)) return;
    const { key } = request.params as { key: string };
    const file = /^[0-9a-f]{64}$/.test(key) ? linkPicturePath(dataDir, key) : null;
    if (!file || !(await fileExists(file))) {
      return sendError(reply, 404, 'not_found', 'Picture not found');
    }
    return reply
      .header('content-type', 'image/webp')
      .header('cache-control', 'private, max-age=86400')
      .send(openRead(file));
  });

  app.post('/boards/:id/trash', { preHandler: signedIn }, async (request, reply) => {
    const loaded = loadBoard(request, reply);
    if (!loaded) return;
    const { row } = loaded;
    if (!requireManager(request, reply, row.projectId)) return;
    if (row.isRoot) return badRequest(reply, 'A project’s main board cannot be moved to the trash');
    const now = new Date();
    db.update(boards).set({ trashedAt: now, updatedAt: now }).where(eq(boards.id, row.id)).run();
    return summary(db.select().from(boards).where(eq(boards.id, row.id)).get()!);
  });

  app.post('/boards/:id/restore', { preHandler: signedIn }, async (request, reply) => {
    const loaded = loadBoard(request, reply, { includeTrashed: true });
    if (!loaded) return;
    const { row } = loaded;
    if (!requireManager(request, reply, row.projectId)) return;
    if (row.trashedAt) {
      db.update(boards)
        .set({ trashedAt: null, updatedAt: new Date() })
        .where(eq(boards.id, row.id))
        .run();
    }
    return summary(db.select().from(boards).where(eq(boards.id, row.id)).get()!);
  });
};
