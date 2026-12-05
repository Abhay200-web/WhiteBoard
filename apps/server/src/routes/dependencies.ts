import {
  addDependencyRequestSchema,
  dependencyEdgeListSchema,
  taskDependencyListSchema,
  type DependencyEdge,
  type TaskDependency,
} from '@whiteboard/core';
import { taskDependencies, tasks, type Db } from '@whiteboard/db';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';

import { authenticate, badRequest, requireRole, sendError, ALL_ROLES } from '../plugins/auth';
import type { EventHub } from '../events/hub';
import { announceTaskChange } from '../projects/notify';
import { taskAccess } from '../projects/taskAccess';

/** The tasks `taskId` has to wait for, read straight from the table. */
function prerequisites(db: Db, taskId: string): TaskDependency[] {
  return db
    .select({ id: tasks.id, title: tasks.title })
    .from(taskDependencies)
    .innerJoin(tasks, eq(tasks.id, taskDependencies.dependsOnId))
    .where(eq(taskDependencies.taskId, taskId))
    .all();
}

/**
 * Whether `from` already waits, directly or through other tasks, for `target`. Adding the edge
 * `target -> from` would then close a cycle.
 */
function waitsFor(db: Db, from: string, target: string): boolean {
  const seen = new Set<string>();
  let frontier = [from];
  while (frontier.length > 0) {
    if (frontier.includes(target)) return true;
    for (const id of frontier) seen.add(id);
    const next = db
      .select({ id: taskDependencies.dependsOnId })
      .from(taskDependencies)
      .where(inArray(taskDependencies.taskId, frontier))
      .all()
      .map((row) => row.id)
      .filter((id) => !seen.has(id));
    frontier = [...new Set(next)];
  }
  return false;
}

/**
 * Task dependencies: "this task starts after that one". Anyone on the project can read them;
 * only a manager changes them. Both tasks are in one project, and no cycle is allowed.
 */
export const dependencyRoutes: FastifyPluginAsync<{ db: Db; hub: EventHub }> = async (
  app,
  { db, hub },
) => {
  const signedIn = [authenticate(db), requireRole(ALL_ROLES)];
  const { loadProjectId, loadTask } = taskAccess(db);
  const changed = (projectId: string, taskId: string) =>
    announceTaskChange(db, hub, projectId, taskId);

  app.get('/tasks/:id/dependencies', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    return task ? taskDependencyListSchema.parse(prerequisites(db, task.id)) : undefined;
  });

  app.post('/tasks/:id/dependencies', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'manage');
    if (!task) return;
    const parsed = addDependencyRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const { dependsOnId } = parsed.data;
    if (dependsOnId === task.id) {
      return badRequest(reply, 'A task cannot wait for itself');
    }
    const other = db
      .select({ projectId: tasks.projectId })
      .from(tasks)
      .where(eq(tasks.id, dependsOnId))
      .get();
    if (!other || other.projectId !== task.projectId) {
      return badRequest(reply, 'That task is not on this project');
    }
    if (waitsFor(db, dependsOnId, task.id)) {
      return badRequest(reply, 'That would make the tasks wait for each other');
    }
    db.insert(taskDependencies)
      .values({ taskId: task.id, dependsOnId })
      .onConflictDoNothing()
      .run();
    changed(task.projectId, task.id);
    return reply.code(201).send(taskDependencyListSchema.parse(prerequisites(db, task.id)));
  });

  app.delete(
    '/tasks/:id/dependencies/:dependsOnId',
    { preHandler: signedIn },
    async (request, reply) => {
      const task = loadTask(request, reply, 'manage');
      if (!task) return;
      const { dependsOnId } = request.params as { dependsOnId: string };
      const removed = db
        .delete(taskDependencies)
        .where(
          and(eq(taskDependencies.taskId, task.id), eq(taskDependencies.dependsOnId, dependsOnId)),
        )
        .run();
      if (removed.changes === 0) {
        return sendError(reply, 404, 'not_found', 'That dependency does not exist');
      }
      changed(task.projectId, task.id);
      return taskDependencyListSchema.parse(prerequisites(db, task.id));
    },
  );

  /** Every dependency in the project, for drawing the timeline. */
  app.get('/projects/:id/dependencies', { preHandler: signedIn }, async (request, reply) => {
    const projectId = loadProjectId(request, reply, 'view');
    if (!projectId) return;
    const edges: DependencyEdge[] = db
      .select({ taskId: taskDependencies.taskId, dependsOnId: taskDependencies.dependsOnId })
      .from(taskDependencies)
      .innerJoin(tasks, eq(tasks.id, taskDependencies.taskId))
      .where(eq(tasks.projectId, projectId))
      .all();
    return dependencyEdgeListSchema.parse(edges);
  });
};
