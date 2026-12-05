import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

type Person = Awaited<ReturnType<typeof seedUser>>;

let host: TestHost;
let owner: { token: string; workspaceId: string };
let manager: Person;
let artist: Person;
let outsider: Person;
let projectId: string;
let other: string;
let a: string;
let b: string;
let c: string;

const call = (method: 'GET' | 'POST' | 'DELETE', url: string, token?: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const addTask = async (title: string, pid = projectId) =>
  (await call('POST', `/projects/${pid}/tasks`, manager.token, { title })).json().id as string;

beforeEach(async () => {
  host = createTestHost();
  owner = await setupOwner(host);
  manager = await seedUser(host.db, owner.workspaceId, 'member');
  artist = await seedUser(host.db, owner.workspaceId, 'guest');
  outsider = await seedUser(host.db, owner.workspaceId, 'member');
  projectId = (await call('POST', '/projects', manager.token, { name: 'Logo' })).json().id;
  await call('POST', `/projects/${projectId}/members`, manager.token, {
    userId: artist.id,
    role: 'artist',
  });
  const otherProject = (
    await call('POST', '/projects', outsider.token, { name: 'Elsewhere' })
  ).json().id as string;
  other = await addTask('Other project task', otherProject);
  a = await addTask('Sketch');
  b = await addTask('Ink');
  c = await addTask('Colour');
});
afterEach(() => host.cleanup());

describe('task dependencies', () => {
  it('adds, lists and removes prerequisites; a repeat add changes nothing', async () => {
    const added = await call('POST', `/tasks/${b}/dependencies`, manager.token, {
      dependsOnId: a,
    });
    expect(added.statusCode).toBe(201);
    expect(added.json()).toEqual([{ id: a, title: 'Sketch' }]);

    const again = await call('POST', `/tasks/${b}/dependencies`, manager.token, {
      dependsOnId: a,
    });
    expect(again.json()).toHaveLength(1);

    const listed = await call('GET', `/tasks/${b}/dependencies`, artist.token);
    expect(listed.json()).toEqual([{ id: a, title: 'Sketch' }]);

    const removed = await call('DELETE', `/tasks/${b}/dependencies/${a}`, manager.token);
    expect(removed.json()).toEqual([]);
    expect((await call('DELETE', `/tasks/${b}/dependencies/${a}`, manager.token)).statusCode).toBe(
      404,
    );
  });

  it('lists every dependency of the project for the timeline', async () => {
    await call('POST', `/tasks/${b}/dependencies`, manager.token, { dependsOnId: a });
    await call('POST', `/tasks/${c}/dependencies`, manager.token, { dependsOnId: b });
    const edges = await call('GET', `/projects/${projectId}/dependencies`, artist.token);
    expect(edges.json()).toEqual(
      expect.arrayContaining([
        { taskId: b, dependsOnId: a },
        { taskId: c, dependsOnId: b },
      ]),
    );
    expect(edges.json()).toHaveLength(2);
  });

  it('refuses a task on itself, a task from another project, and a cycle', async () => {
    const self = await call('POST', `/tasks/${a}/dependencies`, manager.token, {
      dependsOnId: a,
    });
    expect(self.statusCode).toBe(400);

    const foreign = await call('POST', `/tasks/${a}/dependencies`, manager.token, {
      dependsOnId: other,
    });
    expect(foreign.statusCode).toBe(400);

    await call('POST', `/tasks/${b}/dependencies`, manager.token, { dependsOnId: a });
    await call('POST', `/tasks/${c}/dependencies`, manager.token, { dependsOnId: b });
    // a waits for nothing yet; c -> b -> a, so a -> c would close a loop.
    const loop = await call('POST', `/tasks/${a}/dependencies`, manager.token, {
      dependsOnId: c,
    });
    expect(loop.statusCode).toBe(400);
    expect(loop.json().message).toMatch(/wait for each other/);
  });

  it('lets only managers change dependencies; outsiders get 404', async () => {
    const artistAdd = await call('POST', `/tasks/${b}/dependencies`, artist.token, {
      dependsOnId: a,
    });
    expect(artistAdd.statusCode).toBe(403);
    const outsiderAdd = await call('POST', `/tasks/${b}/dependencies`, outsider.token, {
      dependsOnId: a,
    });
    expect(outsiderAdd.statusCode).toBe(404);
    expect((await call('GET', `/tasks/${b}/dependencies`, outsider.token)).statusCode).toBe(404);
    expect((await call('GET', `/tasks/${b}/dependencies`)).statusCode).toBe(401);
  });

  it('removes a dependency when the prerequisite task is deleted', async () => {
    await call('POST', `/tasks/${b}/dependencies`, manager.token, { dependsOnId: a });
    await call('DELETE', `/tasks/${a}`, manager.token);
    const listed = await call('GET', `/tasks/${b}/dependencies`, manager.token);
    expect(listed.json()).toEqual([]);
  });
});
