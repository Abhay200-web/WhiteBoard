import { timeLogSchema, type TimeLog } from '@whiteboard/core';
import { tasks, timeEntries, users, type Db } from '@whiteboard/db';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'node:crypto';

import type { EventHub } from '../events/hub';
import { sendError, authenticate, requireRole, ALL_ROLES } from '../plugins/auth';
import { announceTaskChange } from '../projects/notify';
import { taskAccess } from '../projects/taskAccess';

/** Every timer run on the task, newest first, and the total of the finished runs. */
function timeLog(db: Db, taskId: string): TimeLog {
  const rows = db
    .select({
      id: timeEntries.id,
      userId: timeEntries.userId,
      userName: users.name,
      startedAt: timeEntries.startedAt,
      endedAt: timeEntries.endedAt,
    })
    .from(timeEntries)
    .innerJoin(users, eq(users.id, timeEntries.userId))
    .where(eq(timeEntries.taskId, taskId))
    .orderBy(desc(timeEntries.startedAt))
    .all();
  const entries = rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    startedAt: r.startedAt.getTime(),
    endedAt: r.endedAt?.getTime() ?? null,
  }));
  const totalMs = entries.reduce(
    (sum, e) => (e.endedAt === null ? sum : sum + (e.endedAt - e.startedAt)),
    0,
  );
  return timeLogSchema.parse({ entries, totalMs });
}

/**
 * Time tracking: a person runs one timer at a time, on any task they can see. Starting a timer
 * stops the one they had running, so the totals never overlap. Everyone who can see the project
 * can read the log; each person only stops their own timer.
 */
export const timeRoutes: FastifyPluginAsync<{ db: Db; hub: EventHub }> = async (
  app,
  { db, hub },
) => {
  const signedIn = [authenticate(db), requireRole(ALL_ROLES)];
  const { loadTask } = taskAccess(db);
  const changed = (projectId: string, taskId: string) =>
    announceTaskChange(db, hub, projectId, taskId);

  app.get('/tasks/:id/time', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    return task ? timeLog(db, task.id) : undefined;
  });

  app.post('/tasks/:id/time/start', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    if (!task) return;
    const userId = request.auth!.user.id;
    const running = db
      .select({ id: timeEntries.id, taskId: timeEntries.taskId, projectId: tasks.projectId })
      .from(timeEntries)
      .innerJoin(tasks, eq(tasks.id, timeEntries.taskId))
      .where(and(eq(timeEntries.userId, userId), isNull(timeEntries.endedAt)))
      .all();
    if (running.some((r) => r.taskId === task.id)) return timeLog(db, task.id);

    const now = Date.now();
    for (const r of running) {
      db.update(timeEntries)
        .set({ endedAt: new Date(now) })
        .where(eq(timeEntries.id, r.id))
        .run();
      changed(r.projectId, r.taskId);
    }
    db.insert(timeEntries)
      .values({ id: randomUUID(), taskId: task.id, userId, startedAt: new Date(now) })
      .run();
    changed(task.projectId, task.id);
    return reply.code(201).send(timeLog(db, task.id));
  });

  app.post('/tasks/:id/time/stop', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    if (!task) return;
    const stopped = db
      .update(timeEntries)
      .set({ endedAt: new Date() })
      .where(
        and(
          eq(timeEntries.taskId, task.id),
          eq(timeEntries.userId, request.auth!.user.id),
          isNull(timeEntries.endedAt),
        ),
      )
      .run();
    if (stopped.changes === 0) {
      return sendError(reply, 404, 'not_found', 'You have no timer running on this task');
    }
    changed(task.projectId, task.id);
    return timeLog(db, task.id);
  });
};
