import { randomUUID } from 'node:crypto';

import {
  attachedFileListSchema,
  attachTaskFileRequestSchema,
  canMoveTask,
  createSubtaskRequestSchema,
  createTaskRequestSchema,
  myTaskListSchema,
  nextOccurrence,
  setAssigneesRequestSchema,
  SORT_STEP,
  subtaskListSchema,
  taskCalendar,
  taskListSchema,
  taskSchema,
  updateSubtaskRequestSchema,
  type CalendarTask,
  updateTaskRequestSchema,
  type MyTask,
  type Recurrence,
  type TaskEvent,
} from '@whiteboard/core';
import {
  files,
  projectMembers,
  projects,
  subtasks,
  taskAssignees,
  taskFiles,
  taskStatuses,
  tasks,
  users,
  type Db,
  type DbTx,
} from '@whiteboard/db';
import { and, asc, eq, inArray, ne, notInArray, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';

import { authenticate, badRequest, requireRole, sendError, ALL_ROLES } from '../plugins/auth';
import { canManageProject, isAdmin } from '../projects/access';
import type { EventHub } from '../events/hub';
import { recordHistory } from '../projects/history';
import { announceTaskChange, notify, taskAudience } from '../projects/notify';
import { nextTaskKey, taskAccess } from '../projects/taskAccess';
import { canAccessFile } from './files';

type TaskRow = typeof tasks.$inferSelect;
type Tx = DbTx;

/** A calendar file (.ics) of these tasks; tasks without a due date are left out. */
function sendCalendar(reply: FastifyReply, name: string, rows: MyTask[], fileName: string) {
  const events: CalendarTask[] = rows.map((t) => ({
    id: t.id,
    title: t.title,
    startAt: t.startAt,
    dueAt: t.dueAt,
    priority: t.priority,
    statusName: t.statusName,
    projectName: t.projectName,
    assignees: t.assignees.map((a) => a.name),
  }));
  reply.type('text/calendar; charset=utf-8');
  reply.header('content-disposition', `attachment; filename="${fileName}"`);
  return reply.send(taskCalendar(name, events, Date.now()));
}

/** A file name from a project name: letters, digits, spaces and a few marks only. */
const fileSafe = (name: string) => name.replace(/[^\w .-]+/g, '_').trim() || 'project';

export const taskRoutes: FastifyPluginAsync<{ db: Db; hub: EventHub }> = async (
  app,
  { db, hub },
) => {
  const signedIn = [authenticate(db), requireRole(ALL_ROLES)];
  const { loadProjectId, loadTask, loadSubtask, isAssignee, allProjectMembers } = taskAccess(db);
  /** After a change is saved: open apps showing this project reload the task. */
  const changed = (projectId: string, taskId: string) =>
    announceTaskChange(db, hub, projectId, taskId);

  const NOT_MEMBERS = 'Tasks can only be assigned to people on this project';
  const refuseMove = (reply: FastifyReply, statusName: string) =>
    sendError(reply, 403, 'forbidden', `You cannot move this task to ${statusName}`);

  // --- reading -----------------------------------------------------------------------------

  const statusOf = (projectId: string, statusId: string) =>
    db
      .select()
      .from(taskStatuses)
      .where(and(eq(taskStatuses.id, statusId), eq(taskStatuses.projectId, projectId)))
      .get();

  /** New checklist items go to the end of their list. */
  const nextSubtaskKey = (taskId: string) =>
    SORT_STEP +
    (db
      .select({ max: sql<number | null>`max(${subtasks.sortKey})` })
      .from(subtasks)
      .where(eq(subtasks.taskId, taskId))
      .get()?.max ?? 0);

  /** Task rows to API objects, with three batched queries however many tasks there are. */
  function serialize(rows: TaskRow[]) {
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return [];
    const people = db
      .select({ taskId: taskAssignees.taskId, userId: users.id, name: users.name })
      .from(taskAssignees)
      .innerJoin(users, eq(users.id, taskAssignees.userId))
      .where(inArray(taskAssignees.taskId, ids))
      .orderBy(asc(users.name))
      .all();
    const checklist = db
      .select({
        taskId: subtasks.taskId,
        total: sql<number>`count(*)`,
        done: sql<number>`sum(${subtasks.done})`,
      })
      .from(subtasks)
      .where(inArray(subtasks.taskId, ids))
      .groupBy(subtasks.taskId)
      .all();
    const attached = db
      .select({ taskId: taskFiles.taskId, count: sql<number>`count(*)` })
      .from(taskFiles)
      .where(inArray(taskFiles.taskId, ids))
      .groupBy(taskFiles.taskId)
      .all();
    // Group once so each task is a lookup, not a scan of every row.
    const assigneesOf = new Map<string, { userId: string; name: string }[]>();
    for (const { taskId, userId, name } of people) {
      const list = assigneesOf.get(taskId) ?? [];
      list.push({ userId, name });
      assigneesOf.set(taskId, list);
    }
    const countsOf = new Map(checklist.map((c) => [c.taskId, c]));
    const filesOf = new Map(attached.map((a) => [a.taskId, a.count]));
    return rows.map((row) => {
      const counts = countsOf.get(row.id);
      return taskSchema.parse({
        id: row.id,
        projectId: row.projectId,
        statusId: row.statusId,
        title: row.title,
        description: row.description ?? null,
        priority: row.priority,
        startAt: row.startAt?.getTime() ?? null,
        dueAt: row.dueAt?.getTime() ?? null,
        recurrence: row.recurrence ?? null,
        pinned: row.pinned,
        sortKey: row.sortKey,
        createdBy: row.createdBy,
        createdAt: row.createdAt.getTime(),
        updatedAt: row.updatedAt.getTime(),
        assignees: assigneesOf.get(row.id) ?? [],
        subtaskCounts: { done: Number(counts?.done ?? 0), total: counts?.total ?? 0 },
        fileCount: filesOf.get(row.id) ?? 0,
      });
    });
  }

  const reload = (id: string) =>
    serialize([db.select().from(tasks).where(eq(tasks.id, id)).get()!])[0];

  /** Display names by user id, for history entries. */
  const namesOf = (ids: string[]) =>
    new Map(
      db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, ids))
        .all()
        .map((u) => [u.id, u.name]),
    );

  function writeAssignees(tx: Tx, taskId: string, userIds: string[]) {
    tx.delete(taskAssignees).where(eq(taskAssignees.taskId, taskId)).run();
    const unique = [...new Set(userIds)];
    if (unique.length > 0) {
      tx.insert(taskAssignees)
        .values(unique.map((userId) => ({ taskId, userId })))
        .run();
    }
  }

  // --- statuses and tasks ------------------------------------------------------------------

  // The statuses themselves are read and changed in routes/statuses.ts.

  /** All tasks of a project, column by column, each column in its own order. */
  app.get('/projects/:id/tasks', { preHandler: signedIn }, async (request, reply) => {
    const projectId = loadProjectId(request, reply, 'view');
    if (!projectId) return;
    const rows = db
      .select({ task: tasks })
      .from(tasks)
      .innerJoin(taskStatuses, eq(taskStatuses.id, tasks.statusId))
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(taskStatuses.sortKey), asc(tasks.sortKey))
      .all();
    return taskListSchema.parse(serialize(rows.map((r) => r.task)));
  });

  /** Every task of the project as a calendar file, for the people who may view the project. */
  app.get('/projects/:id/tasks.ics', { preHandler: signedIn }, async (request, reply) => {
    const projectId = loadProjectId(request, reply, 'view');
    if (!projectId) return;
    const rows = db
      .select({ task: tasks, projectName: projects.name, statusName: taskStatuses.name })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .innerJoin(taskStatuses, eq(taskStatuses.id, tasks.statusId))
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(taskStatuses.sortKey), asc(tasks.sortKey))
      .all();
    const serialized = serialize(rows.map((r) => r.task));
    const named: MyTask[] = rows.map((row, i) => ({
      ...serialized[i]!,
      projectName: row.projectName,
      statusName: row.statusName,
    }));
    const project =
      rows[0]?.projectName ??
      db.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId)).get()!
        .name;
    return sendCalendar(reply, project, named, `${fileSafe(project)}-tasks.ics`);
  });

  // --- across projects ("My tasks", review queue) ------------------------------------------

  /** Tasks matching `where` in projects that are not archived, with project and status names. */
  function listAcrossProjects(where: SQL | undefined) {
    const rows = db
      .select({ task: tasks, projectName: projects.name, statusName: taskStatuses.name })
      .from(tasks)
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .innerJoin(taskStatuses, eq(taskStatuses.id, tasks.statusId))
      .where(and(ne(projects.status, 'archived'), where))
      .orderBy(asc(tasks.createdAt))
      .all();
    return myTaskListSchema.parse(
      serialize(rows.map((r) => r.task)).map((task, i) => ({
        ...task,
        projectName: rows[i]!.projectName,
        statusName: rows[i]!.statusName,
      })),
    );
  }

  /** My open work everywhere: assigned to me, not approved or done. The web groups it by date. */
  /** My open tasks, in every project (the work I still have to do). */
  const myOpenTasks = (userId: string) => {
    const mine = db
      .select({ id: taskAssignees.taskId })
      .from(taskAssignees)
      .where(eq(taskAssignees.userId, userId));
    return listAcrossProjects(
      and(inArray(tasks.id, mine), notInArray(taskStatuses.kind, ['approved', 'done'])),
    );
  };

  app.get('/me/tasks', { preHandler: signedIn }, async (request) =>
    myOpenTasks(request.auth!.user.id),
  );

  /** My open tasks as a calendar file (.ics), for Outlook, Google or Apple Calendar. */
  app.get('/me/tasks.ics', { preHandler: signedIn }, async (request, reply) =>
    sendCalendar(reply, 'My tasks', myOpenTasks(request.auth!.user.id), 'whiteboard-my-tasks.ics'),
  );

  /** Tasks waiting for review in the projects I manage (admins: all). Artists get an empty list. */
  app.get('/me/review-queue', { preHandler: signedIn }, async (request) => {
    const auth = request.auth!;
    const managed = db
      .select({ id: projectMembers.projectId })
      .from(projectMembers)
      .where(and(eq(projectMembers.userId, auth.user.id), eq(projectMembers.role, 'manager')));
    return listAcrossProjects(
      and(
        eq(taskStatuses.kind, 'review'),
        isAdmin(auth) ? undefined : inArray(tasks.projectId, managed),
      ),
    );
  });

  app.post('/projects/:id/tasks', { preHandler: signedIn }, async (request, reply) => {
    const projectId = loadProjectId(request, reply, 'manage');
    if (!projectId) return;
    const parsed = createTaskRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const b = parsed.data;
    const status = b.statusId
      ? statusOf(projectId, b.statusId)
      : db
          .select()
          .from(taskStatuses)
          .where(and(eq(taskStatuses.projectId, projectId), eq(taskStatuses.kind, 'todo')))
          .orderBy(asc(taskStatuses.sortKey))
          .get();
    if (!status) return badRequest(reply, 'Unknown status');
    if (!canMoveTask('todo', status.kind, true)) return refuseMove(reply, status.name);
    if (!allProjectMembers(projectId, b.assigneeIds)) return badRequest(reply, NOT_MEMBERS);

    const id = randomUUID();
    const now = new Date();
    db.transaction((tx) => {
      tx.insert(tasks)
        .values({
          id,
          projectId,
          statusId: status.id,
          title: b.title,
          description: b.description ?? null,
          priority: b.priority,
          startAt: b.startAt != null ? new Date(b.startAt) : null,
          dueAt: b.dueAt != null ? new Date(b.dueAt) : null,
          recurrence: b.recurrence ?? null,
          sortKey: nextTaskKey(db, status.id),
          createdBy: request.auth!.user.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      writeAssignees(tx, id, b.assigneeIds);
      recordHistory(tx, id, request.auth!.user.id, { event: 'created' });
      notify(tx, hub, {
        to: b.assigneeIds,
        actorId: request.auth!.user.id,
        kind: 'assigned',
        projectId,
        taskId: id,
      });
    });
    changed(projectId, id);
    return reply.code(201).send(reload(id));
  });

  app.get('/tasks/:id', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    return task ? serialize([task])[0] : undefined;
  });

  /** Managers edit anything; an assignee may only move their task (`statusId`, `sortKey`). */
  app.patch('/tasks/:id', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    if (!task) return;
    const parsed = updateTaskRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const b = parsed.data;
    const auth = request.auth!;
    const isManager = canManageProject(db, auth, task.projectId);
    const onlyMoving = Object.keys(b).every((key) => key === 'statusId' || key === 'sortKey');
    if (!isManager && !(onlyMoving && isAssignee(task.id, auth.user.id))) {
      return sendError(reply, 403, 'forbidden', 'Only a project manager can do this');
    }

    const startAt = b.startAt !== undefined ? b.startAt : (task.startAt?.getTime() ?? null);
    const dueAt = b.dueAt !== undefined ? b.dueAt : (task.dueAt?.getTime() ?? null);
    if (startAt != null && dueAt != null && dueAt < startAt) {
      return badRequest(reply, 'The due date cannot be before the start date');
    }

    let sortKey = b.sortKey;
    let moved: { from: string; to: string } | undefined;
    let finished = false; // moved into a Done status from one that is not Done
    if (b.statusId !== undefined && b.statusId !== task.statusId) {
      const to = statusOf(task.projectId, b.statusId);
      if (!to) return badRequest(reply, 'Unknown status');
      const from = statusOf(task.projectId, task.statusId)!;
      if (!canMoveTask(from.kind, to.kind, isManager)) return refuseMove(reply, to.name);
      sortKey ??= nextTaskKey(db, to.id);
      moved = { from: from.name, to: to.name };
      finished = to.kind === 'done' && from.kind !== 'done';
    }
    const dueBefore = task.dueAt?.getTime() ?? null;
    const nextCopies: string[] = [];
    const rule = b.recurrence !== undefined ? b.recurrence : task.recurrence;

    db.transaction((tx) => {
      tx.update(tasks)
        .set({
          ...(b.title !== undefined && { title: b.title }),
          ...(b.description !== undefined && { description: b.description }),
          ...(b.priority !== undefined && { priority: b.priority }),
          ...(b.startAt !== undefined && {
            startAt: b.startAt != null ? new Date(b.startAt) : null,
          }),
          ...(b.dueAt !== undefined && { dueAt: b.dueAt != null ? new Date(b.dueAt) : null }),
          ...(b.recurrence !== undefined && { recurrence: b.recurrence }),
          ...(b.pinned !== undefined && { pinned: b.pinned }),
          ...(b.statusId !== undefined && { statusId: b.statusId }),
          ...(sortKey !== undefined && { sortKey }),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, task.id))
        .run();
      if (b.sortKey !== undefined)
        spreadIfTied(tx, b.statusId ?? task.statusId, task.id, b.sortKey);
      const record = (change: TaskEvent) => recordHistory(tx, task.id, auth.user.id, change);
      if (moved) {
        record({ event: 'status', ...moved });
        notify(tx, hub, {
          to: taskAudience(tx, task.id),
          actorId: auth.user.id,
          kind: 'status',
          projectId: task.projectId,
          taskId: task.id,
          detail: moved.to,
        });
      }
      if (b.priority !== undefined && b.priority !== task.priority) {
        record({ event: 'priority', from: task.priority, to: b.priority });
      }
      if (b.dueAt !== undefined && b.dueAt !== dueBefore) {
        record({ event: 'due', from: dueBefore, to: b.dueAt });
      }
      if (finished && rule) {
        const copy = spawnNextOccurrence(tx, task, auth.user.id, rule, startAt, dueAt);
        if (copy) nextCopies.push(copy);
      }
    });
    changed(task.projectId, task.id);
    for (const copy of nextCopies) changed(task.projectId, copy);
    return reload(task.id);
  });

  /**
   * A repeating task that is finished makes its next copy: the same title, text, priority and
   * people, the dates one period later, in the first To-do column. The checklist and files are
   * not copied. Returns the new task's id, or null when the project has no To-do column.
   */
  function spawnNextOccurrence(
    tx: Tx,
    task: TaskRow,
    actorId: string,
    rule: Recurrence,
    startAt: number | null,
    dueAt: number | null,
  ): string | null {
    const todo = tx
      .select()
      .from(taskStatuses)
      .where(and(eq(taskStatuses.projectId, task.projectId), eq(taskStatuses.kind, 'todo')))
      .orderBy(asc(taskStatuses.sortKey))
      .get();
    if (!todo) return null;
    const people = tx
      .select({ userId: taskAssignees.userId })
      .from(taskAssignees)
      .where(eq(taskAssignees.taskId, task.id))
      .all()
      .map((row) => row.userId);
    const id = randomUUID();
    const now = new Date();
    tx.insert(tasks)
      .values({
        id,
        projectId: task.projectId,
        statusId: todo.id,
        title: task.title,
        description: task.description,
        priority: task.priority,
        startAt: startAt != null ? new Date(nextOccurrence(startAt, rule)) : null,
        dueAt: dueAt != null ? new Date(nextOccurrence(dueAt, rule)) : null,
        recurrence: rule,
        pinned: task.pinned,
        sortKey: nextTaskKey(db, todo.id),
        createdBy: actorId,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    writeAssignees(tx, id, people);
    recordHistory(tx, id, actorId, { event: 'created' });
    if (people.length > 0) {
      notify(tx, hub, {
        to: people,
        actorId,
        kind: 'assigned',
        projectId: task.projectId,
        taskId: id,
      });
    }
    return id;
  }

  /**
   * A dropped card can get the same sort key as a neighbour once no gap is left between them.
   * Then renumber the column with fresh gaps, keeping the moved card just after the one it tied
   * with (the web puts a card before its target by taking the floor of the midpoint).
   */
  function spreadIfTied(tx: Tx, statusId: string, movedId: string, sortKey: number) {
    const column = tx
      .select({ id: tasks.id, sortKey: tasks.sortKey })
      .from(tasks)
      .where(eq(tasks.statusId, statusId))
      .all();
    if (!column.some((t) => t.id !== movedId && t.sortKey === sortKey)) return;
    column.sort(
      (a, b) => a.sortKey - b.sortKey || Number(a.id === movedId) - Number(b.id === movedId),
    );
    column.forEach((t, i) => {
      tx.update(tasks)
        .set({ sortKey: (i + 1) * SORT_STEP })
        .where(eq(tasks.id, t.id))
        .run();
    });
  }

  /** Deletes the task with its assignees, subtasks and attachments (the files stay on the Host). */
  app.delete('/tasks/:id', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'manage');
    if (!task) return;
    db.delete(tasks).where(eq(tasks.id, task.id)).run();
    changed(task.projectId, task.id);
    return reply.code(204).send();
  });

  app.put('/tasks/:id/assignees', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'manage');
    if (!task) return;
    const parsed = setAssigneesRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply);
    if (!allProjectMembers(task.projectId, parsed.data.userIds)) {
      return badRequest(reply, NOT_MEMBERS);
    }
    const before = new Set(reload(task.id)!.assignees.map((a) => a.userId));
    const after = new Set(parsed.data.userIds);
    const added = [...after].filter((id) => !before.has(id));
    const removed = [...before].filter((id) => !after.has(id));
    db.transaction((tx) => {
      writeAssignees(tx, task.id, parsed.data.userIds);
      tx.update(tasks).set({ updatedAt: new Date() }).where(eq(tasks.id, task.id)).run();
      if (added.length + removed.length > 0) {
        const names = namesOf([...added, ...removed]);
        recordHistory(tx, task.id, request.auth!.user.id, {
          event: 'assignees',
          added: added.map((id) => names.get(id)!),
          removed: removed.map((id) => names.get(id)!),
        });
      }
      notify(tx, hub, {
        to: added,
        actorId: request.auth!.user.id,
        kind: 'assigned',
        projectId: task.projectId,
        taskId: task.id,
      });
    });
    changed(task.projectId, task.id);
    return reload(task.id);
  });

  // --- subtasks ----------------------------------------------------------------------------

  const listSubtasks = (taskId: string) =>
    subtaskListSchema.parse(
      db
        .select()
        .from(subtasks)
        .where(eq(subtasks.taskId, taskId))
        .orderBy(asc(subtasks.sortKey))
        .all(),
    );

  app.get('/tasks/:id/subtasks', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    return task ? listSubtasks(task.id) : undefined;
  });

  app.post('/tasks/:id/subtasks', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'manage');
    if (!task) return;
    const parsed = createSubtaskRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    db.insert(subtasks)
      .values({
        id: randomUUID(),
        taskId: task.id,
        title: parsed.data.title,
        sortKey: nextSubtaskKey(task.id),
      })
      .run();
    changed(task.projectId, task.id);
    return reply.code(201).send(listSubtasks(task.id));
  });

  /** Managers rename, reorder or tick; an assignee may only tick (`done`). */
  app.patch('/subtasks/:id', { preHandler: signedIn }, async (request, reply) => {
    const subtask = loadSubtask(request, reply, 'view');
    if (!subtask) return;
    const parsed = updateSubtaskRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply, parsed.error.issues[0]?.message);
    const b = parsed.data;
    const auth = request.auth!;
    const { projectId, taskId } = subtask;
    const onlyTicking = Object.keys(b).every((key) => key === 'done');
    if (
      !canManageProject(db, auth, projectId) &&
      !(onlyTicking && isAssignee(taskId, auth.user.id))
    ) {
      return sendError(reply, 403, 'forbidden', 'Only a project manager can do this');
    }
    db.update(subtasks).set(b).where(eq(subtasks.id, subtask.id)).run();
    changed(projectId, taskId);
    return listSubtasks(taskId);
  });

  app.delete('/subtasks/:id', { preHandler: signedIn }, async (request, reply) => {
    const subtask = loadSubtask(request, reply, 'manage');
    if (!subtask) return;
    db.delete(subtasks).where(eq(subtasks.id, subtask.id)).run();
    changed(subtask.projectId, subtask.taskId);
    return reply.code(204).send();
  });

  // --- task files --------------------------------------------------------------------------

  function listTaskFiles(taskId: string) {
    const rows = db
      .select({
        fileId: taskFiles.fileId,
        addedBy: taskFiles.addedBy,
        addedAt: taskFiles.addedAt,
        name: files.name,
        mimeType: files.mimeType,
        size: files.size,
        thumbnailPath: files.thumbnailPath,
      })
      .from(taskFiles)
      .innerJoin(files, eq(files.id, taskFiles.fileId))
      .where(eq(taskFiles.taskId, taskId))
      .orderBy(asc(taskFiles.addedAt))
      .all();
    return attachedFileListSchema.parse(
      rows.map(({ thumbnailPath, addedAt, ...rest }) => ({
        ...rest,
        addedAt: addedAt.getTime(),
        hasThumbnail: thumbnailPath !== null,
      })),
    );
  }

  app.get('/tasks/:id/files', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'view');
    return task ? listTaskFiles(task.id) : undefined;
  });

  /** Attaches an already-uploaded file (`POST /files`) the caller can read. Managers and admins. */
  app.post('/tasks/:id/files', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'manage');
    if (!task) return;
    const parsed = attachTaskFileRequestSchema.safeParse(request.body);
    if (!parsed.success) return badRequest(reply);
    const file = db.select().from(files).where(eq(files.id, parsed.data.fileId)).get();
    if (!file || !canAccessFile(db, request.auth!, file)) {
      return sendError(reply, 404, 'not_found', 'File not found');
    }
    db.transaction((tx) => {
      const inserted = tx
        .insert(taskFiles)
        .values({
          taskId: task.id,
          fileId: file.id,
          addedBy: request.auth!.user.id,
          addedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning({ fileId: taskFiles.fileId })
        .all();
      // Attaching a file that is already there changes nothing, so it is not recorded.
      if (inserted.length > 0) {
        recordHistory(tx, task.id, request.auth!.user.id, {
          event: 'file',
          name: file.name,
          added: true,
        });
      }
    });
    changed(task.projectId, task.id);
    return reply.code(201).send(listTaskFiles(task.id));
  });

  /** Removes the attachment. The file itself stays on the Host. */
  app.delete('/tasks/:id/files/:fileId', { preHandler: signedIn }, async (request, reply) => {
    const task = loadTask(request, reply, 'manage');
    if (!task) return;
    const { fileId } = request.params as { fileId: string };
    const removed = db.transaction((tx) => {
      const gone = tx
        .delete(taskFiles)
        .where(and(eq(taskFiles.taskId, task.id), eq(taskFiles.fileId, fileId)))
        .returning({ fileId: taskFiles.fileId })
        .all();
      if (gone.length === 0) return false;
      const { name } = tx
        .select({ name: files.name })
        .from(files)
        .where(eq(files.id, fileId))
        .get()!;
      recordHistory(tx, task.id, request.auth!.user.id, { event: 'file', name, added: false });
      return true;
    });
    if (!removed) return sendError(reply, 404, 'not_found', 'File is not on this task');
    changed(task.projectId, task.id);
    return reply.code(204).send();
  });
};
