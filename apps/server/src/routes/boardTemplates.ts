import { randomUUID } from 'node:crypto';

import {
  BUILT_IN_TEMPLATE_PREFIX,
  boardSettingsSchema,
  boardTemplateListSchema,
  boardTemplateSchema,
  createBoardTemplateRequestSchema,
  renameBoardTemplateRequestSchema,
  templateCards,
  type BoardTemplate,
} from '@whiteboard/core';
import { boardTemplates, userBoardSettings, users, type Db } from '@whiteboard/db';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';

import type { AuthContext } from '../auth/sessions';
import { BUILT_IN_TEMPLATES } from '../boards/templates';
import { ALL_ROLES, authenticate, badRequest, requireRole, sendError } from '../plugins/auth';
import { isAdmin } from '../projects/access';

const STAFF_ROLES = ['owner', 'admin', 'member'] as const;

const builtIns: BoardTemplate[] = BUILT_IN_TEMPLATES.map((t) => ({
  id: t.id,
  name: t.name,
  builtIn: true,
  cardCount: t.cards.length,
  createdBy: null,
  createdByName: null,
}));

/**
 * Board templates: the built-in ones, and boards saved as templates by the studio's staff. Anyone
 * on staff can use and save them; a saved one is deleted by whoever saved it, or an admin.
 * Freelancers see only the built-in templates. A new board is started from one with
 * `POST /boards/:id/boards` and `templateId`.
 */
export const boardTemplateRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  const signedIn = [authenticate(db), requireRole(ALL_ROLES)];
  const staff = [authenticate(db), requireRole(STAFF_ROLES)];

  function saved(workspaceId: string): BoardTemplate[] {
    return db
      .select({ template: boardTemplates, createdByName: users.name })
      .from(boardTemplates)
      .innerJoin(users, eq(users.id, boardTemplates.createdBy))
      .where(eq(boardTemplates.workspaceId, workspaceId))
      .orderBy(asc(boardTemplates.name))
      .all()
      .map(({ template, createdByName }) => ({
        id: template.id,
        name: template.name,
        builtIn: false,
        cardCount: Array.isArray(template.cards) ? template.cards.length : 0,
        createdBy: template.createdBy,
        createdByName,
      }));
  }

  app.get('/board-templates', { preHandler: signedIn }, async (request) => {
    const auth = request.auth!;
    const mine = auth.user.role === 'guest' ? [] : saved(auth.workspaceId);
    return boardTemplateListSchema.parse([...builtIns, ...mine]);
  });

  /** A template this person may start a board from: a built-in, or a saved one they can see. */
  function usable(auth: AuthContext, templateId: string): boolean {
    if (templateId.startsWith(BUILT_IN_TEMPLATE_PREFIX)) return true;
    return auth.user.role !== 'guest' && saved(auth.workspaceId).some((t) => t.id === templateId);
  }

  app.get('/me/board-settings', { preHandler: signedIn }, async (request) => {
    const auth = request.auth!;
    const row = db
      .select({ templateId: userBoardSettings.defaultTemplateId })
      .from(userBoardSettings)
      .where(eq(userBoardSettings.userId, auth.user.id))
      .get();
    // A template deleted since it was chosen reads as a blank board.
    const id = row?.templateId && usable(auth, row.templateId) ? row.templateId : null;
    return boardSettingsSchema.parse({ defaultTemplateId: id });
  });

  app.put('/me/board-settings', { preHandler: signedIn }, async (request, reply) => {
    const parsed = boardSettingsSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const auth = request.auth!;
    const id = parsed.data.defaultTemplateId;
    if (id && !usable(auth, id)) return sendError(reply, 404, 'not_found', 'Template not found');
    db.insert(userBoardSettings)
      .values({ userId: auth.user.id, defaultTemplateId: id })
      .onConflictDoUpdate({
        target: userBoardSettings.userId,
        set: { defaultTemplateId: id },
      })
      .run();
    return boardSettingsSchema.parse({ defaultTemplateId: id });
  });

  app.post('/board-templates', { preHandler: staff }, async (request, reply) => {
    const parsed = createBoardTemplateRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const auth = request.auth!;
    const id = randomUUID();
    db.insert(boardTemplates)
      .values({
        id,
        workspaceId: auth.workspaceId,
        name: parsed.data.name,
        cards: templateCards(parsed.data.cards),
        createdBy: auth.user.id,
        createdAt: new Date(),
      })
      .run();
    const created = saved(auth.workspaceId).find((t) => t.id === id)!;
    return reply.code(201).send(boardTemplateSchema.parse(created));
  });

  app.patch('/board-templates/:id', { preHandler: staff }, async (request, reply) => {
    const parsed = renameBoardTemplateRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const { id } = request.params as { id: string };
    const auth = request.auth!;
    const row = db
      .select({ createdBy: boardTemplates.createdBy })
      .from(boardTemplates)
      .where(and(eq(boardTemplates.id, id), eq(boardTemplates.workspaceId, auth.workspaceId)))
      .get();
    if (!row) return sendError(reply, 404, 'not_found', 'Template not found');
    if (row.createdBy !== auth.user.id && !isAdmin(auth)) {
      return sendError(
        reply,
        403,
        'forbidden',
        'Only whoever saved a template, or an admin, can rename it',
      );
    }
    db.update(boardTemplates)
      .set({ name: parsed.data.name })
      .where(eq(boardTemplates.id, id))
      .run();
    return boardTemplateSchema.parse(saved(auth.workspaceId).find((t) => t.id === id)!);
  });

  app.delete('/board-templates/:id', { preHandler: staff }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const auth = request.auth!;
    const row = db
      .select()
      .from(boardTemplates)
      .where(and(eq(boardTemplates.id, id), eq(boardTemplates.workspaceId, auth.workspaceId)))
      .get();
    if (!row) return sendError(reply, 404, 'not_found', 'Template not found');
    if (row.createdBy !== auth.user.id && !isAdmin(auth)) {
      return sendError(
        reply,
        403,
        'forbidden',
        'Only whoever saved a template, or an admin, can delete it',
      );
    }
    db.delete(boardTemplates).where(eq(boardTemplates.id, id)).run();
    return reply.code(204).send();
  });
};
