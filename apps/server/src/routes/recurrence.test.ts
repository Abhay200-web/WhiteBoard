import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

type Person = Awaited<ReturnType<typeof seedUser>>;
type Row = {
  id: string;
  title: string;
  statusId: string;
  dueAt: number | null;
  recurrence: string | null;
  assignees: { userId: string }[];
};

const DAY = 86_400_000;
const WEEK_START = new Date(2027, 2, 1, 9).getTime(); // 1 March 2027, 09:00 local

let host: TestHost;
let manager: Person;
let artist: Person;
let projectId: string;
let todoId: string;
let doneId: string;
let doingId: string;

const call = (method: 'GET' | 'POST' | 'PATCH', url: string, token?: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const allTasks = async () =>
  (await call('GET', `/projects/${projectId}/tasks`, manager.token)).json() as Row[];

beforeEach(async () => {
  host = createTestHost();
  const owner = await setupOwner(host);
  manager = await seedUser(host.db, owner.workspaceId, 'member');
  artist = await seedUser(host.db, owner.workspaceId, 'guest');
  projectId = (await call('POST', '/projects', manager.token, { name: 'Weekly report' })).json().id;
  await call('POST', `/projects/${projectId}/members`, manager.token, {
    userId: artist.id,
    role: 'artist',
  });
  const statuses = (await call('GET', `/projects/${projectId}/statuses`, manager.token)).json() as {
    id: string;
    kind: string;
  }[];
  todoId = statuses.find((s) => s.kind === 'todo')!.id;
  doingId = statuses.find((s) => s.kind === 'doing')!.id;
  doneId = statuses.find((s) => s.kind === 'done')!.id;
});
afterEach(() => host.cleanup());

describe('repeating tasks', () => {
  it('a finished weekly task leaves its next copy in To do, a week later, with the same people', async () => {
    const created = await call('POST', `/projects/${projectId}/tasks`, manager.token, {
      title: 'Weekly report',
      description: null,
      dueAt: WEEK_START,
      recurrence: 'weekly',
      assigneeIds: [artist.id],
      statusId: doingId,
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id as string;

    const done = await call('PATCH', `/tasks/${id}`, manager.token, { statusId: doneId });
    expect(done.statusCode).toBe(200);
    expect(done.json().recurrence).toBe('weekly');

    const copies = (await allTasks()).filter((t) => t.id !== id);
    expect(copies).toHaveLength(1);
    const [copy] = copies;
    expect(copy!.title).toBe('Weekly report');
    expect(copy!.statusId).toBe(todoId);
    expect(copy!.dueAt).toBe(WEEK_START + 7 * DAY);
    expect(copy!.recurrence).toBe('weekly');
    expect(copy!.assignees.map((a) => a.userId)).toEqual([artist.id]);
  });

  it('a daily task moves one day on, and a task without dates still gets a copy', async () => {
    const dated = (
      await call('POST', `/projects/${projectId}/tasks`, manager.token, {
        title: 'Check inbox',
        dueAt: WEEK_START,
        recurrence: 'daily',
        statusId: doingId,
      })
    ).json().id as string;
    const undated = (
      await call('POST', `/projects/${projectId}/tasks`, manager.token, {
        title: 'Water plants',
        recurrence: 'monthly',
        statusId: doingId,
      })
    ).json().id as string;

    await call('PATCH', `/tasks/${dated}`, manager.token, { statusId: doneId });
    await call('PATCH', `/tasks/${undated}`, manager.token, { statusId: doneId });

    const copies = await allTasks();
    const daily = copies.find((t) => t.title === 'Check inbox' && t.id !== dated);
    expect(daily!.dueAt).toBe(WEEK_START + DAY);
    const monthly = copies.find((t) => t.title === 'Water plants' && t.id !== undated);
    expect(monthly!.dueAt).toBeNull();
    expect(monthly!.recurrence).toBe('monthly');
  });

  it('a task that does not repeat leaves no copy', async () => {
    const id = (
      await call('POST', `/projects/${projectId}/tasks`, manager.token, {
        title: 'One-off',
        statusId: doingId,
      })
    ).json().id as string;
    await call('PATCH', `/tasks/${id}`, manager.token, { statusId: doneId });
    expect(await allTasks()).toHaveLength(1);
  });

  it('a repeat is set by a manager; an artist cannot change it', async () => {
    const id = (
      await call('POST', `/projects/${projectId}/tasks`, manager.token, {
        title: 'Logo',
        assigneeIds: [artist.id],
        statusId: doingId,
      })
    ).json().id as string;
    const refused = await call('PATCH', `/tasks/${id}`, artist.token, { recurrence: 'weekly' });
    expect(refused.statusCode).toBe(403);
    const set = await call('PATCH', `/tasks/${id}`, manager.token, { recurrence: 'weekly' });
    expect(set.json().recurrence).toBe('weekly');
  });

  it('moving a finished repeating task again does not make a second copy', async () => {
    const id = (
      await call('POST', `/projects/${projectId}/tasks`, manager.token, {
        title: 'Weekly report',
        recurrence: 'weekly',
        statusId: doneId,
      })
    ).json().id as string;
    // Already Done: a status change to Done again is not a completion.
    await call('PATCH', `/tasks/${id}`, manager.token, { sortKey: 5000 });
    expect(await allTasks()).toHaveLength(1);
  });
});
