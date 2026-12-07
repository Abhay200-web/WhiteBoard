import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

type Person = Awaited<ReturnType<typeof seedUser>>;
type Row = { id: string; pinned: boolean };

let host: TestHost;
let manager: Person;
let artist: Person;
let projectId: string;

const call = (method: 'GET' | 'POST' | 'PATCH', url: string, token?: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const allTasks = async () =>
  (await call('GET', `/projects/${projectId}/tasks`, manager.token)).json() as Row[];

const newTask = async (body: object) =>
  (await call('POST', `/projects/${projectId}/tasks`, manager.token, body)).json().id as string;

beforeEach(async () => {
  host = createTestHost();
  const owner = await setupOwner(host);
  manager = await seedUser(host.db, owner.workspaceId, 'member');
  artist = await seedUser(host.db, owner.workspaceId, 'guest');
  projectId = (await call('POST', '/projects', manager.token, { name: 'Pins' })).json().id;
  await call('POST', `/projects/${projectId}/members`, manager.token, {
    userId: artist.id,
    role: 'artist',
  });
});
afterEach(() => host.cleanup());

describe('pinned tasks', () => {
  it('a new task is not pinned; a manager pins and unpins it', async () => {
    const id = await newTask({ title: 'Brief' });
    expect((await allTasks()).find((t) => t.id === id)?.pinned).toBe(false);

    const pinned = await call('PATCH', `/tasks/${id}`, manager.token, { pinned: true });
    expect(pinned.statusCode).toBe(200);
    expect(pinned.json().pinned).toBe(true);
    expect((await allTasks()).find((t) => t.id === id)?.pinned).toBe(true);

    await call('PATCH', `/tasks/${id}`, manager.token, { pinned: false });
    expect((await allTasks()).find((t) => t.id === id)?.pinned).toBe(false);
  });

  it('an artist cannot pin, even a task assigned to them', async () => {
    const id = await newTask({ title: 'Sketch', assigneeIds: [artist.id] });
    const refused = await call('PATCH', `/tasks/${id}`, artist.token, { pinned: true });
    expect(refused.statusCode).toBe(403);
    expect((await allTasks()).find((t) => t.id === id)?.pinned).toBe(false);
  });

  it('the next copy of a pinned repeating task is pinned too', async () => {
    const statuses = (
      await call('GET', `/projects/${projectId}/statuses`, manager.token)
    ).json() as {
      id: string;
      kind: string;
    }[];
    const doneId = statuses.find((s) => s.kind === 'done')!.id;
    const id = await newTask({ title: 'Weekly report', recurrence: 'weekly' });
    await call('PATCH', `/tasks/${id}`, manager.token, { pinned: true });
    await call('PATCH', `/tasks/${id}`, manager.token, { statusId: doneId });
    const copies = (await allTasks()).filter((t) => t.id !== id);
    expect(copies).toHaveLength(1);
    expect(copies[0]!.pinned).toBe(true);
  });
});
