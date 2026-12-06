import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

type Person = Awaited<ReturnType<typeof seedUser>>;

let host: TestHost;
let owner: { token: string; workspaceId: string };
let manager: Person;
let artist: Person;
let outsider: Person;
let projectId: string;
let a: string;
let b: string;

const call = (method: 'GET' | 'POST', url: string, token?: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const addTask = async (title: string) =>
  (await call('POST', `/projects/${projectId}/tasks`, manager.token, { title })).json()
    .id as string;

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
  a = await addTask('Sketch');
  b = await addTask('Ink');
});
afterEach(() => host.cleanup());

describe('time tracking', () => {
  it('starts and stops a timer, and the log keeps the finished run', async () => {
    const started = await call('POST', `/tasks/${a}/time/start`, artist.token);
    expect(started.statusCode).toBe(201);
    expect(started.json().entries).toHaveLength(1);
    expect(started.json().entries[0]).toMatchObject({
      userName: expect.any(String),
      endedAt: null,
    });

    const stopped = await call('POST', `/tasks/${a}/time/stop`, artist.token);
    expect(stopped.statusCode).toBe(200);
    const [entry] = stopped.json().entries;
    expect(entry.endedAt).not.toBeNull();
    expect(stopped.json().totalMs).toBe(entry.endedAt - entry.startedAt);
  });

  it('starting a timer on one task stops the one already running', async () => {
    await call('POST', `/tasks/${a}/time/start`, artist.token);
    await call('POST', `/tasks/${b}/time/start`, artist.token);

    const sketch = (await call('GET', `/tasks/${a}/time`, artist.token)).json();
    const ink = (await call('GET', `/tasks/${b}/time`, artist.token)).json();
    expect(sketch.entries[0].endedAt).not.toBeNull();
    expect(ink.entries[0].endedAt).toBeNull();
  });

  it('starting a timer that is already running adds no second run', async () => {
    await call('POST', `/tasks/${a}/time/start`, artist.token);
    const again = await call('POST', `/tasks/${a}/time/start`, artist.token);
    expect(again.statusCode).toBe(200);
    expect(again.json().entries).toHaveLength(1);
  });

  it('refuses to stop when no timer is running on the task', async () => {
    const res = await call('POST', `/tasks/${a}/time/stop`, artist.token);
    expect(res.statusCode).toBe(404);
  });

  it('only stops the caller’s own timer', async () => {
    await call('POST', `/tasks/${a}/time/start`, manager.token);
    const res = await call('POST', `/tasks/${a}/time/stop`, artist.token);
    expect(res.statusCode).toBe(404);
    const log = (await call('GET', `/tasks/${a}/time`, manager.token)).json();
    expect(log.entries[0].endedAt).toBeNull();
  });

  it('hides the log and timers from people who cannot see the project', async () => {
    expect((await call('GET', `/tasks/${a}/time`, outsider.token)).statusCode).toBe(404);
    expect((await call('POST', `/tasks/${a}/time/start`, outsider.token)).statusCode).toBe(404);
  });

  it('needs a sign-in', async () => {
    expect((await call('GET', `/tasks/${a}/time`)).statusCode).toBe(401);
  });
});
