import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  bearer,
  createTestHost,
  removeMember,
  seedUser,
  setupOwner,
  type TestHost,
} from '../test-helpers';

type Person = Awaited<ReturnType<typeof seedUser>>;

const DAY = 86_400_000;

let host: TestHost;
let owner: { token: string; workspaceId: string };
let manager: Person;
let projectId: string;

const call = (method: 'GET' | 'POST', url: string, token?: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const restore = (body: object, token = manager.token) =>
  call('POST', `/projects/${projectId}/members/restore`, token, body);

const signIn = (who: Person) =>
  call('POST', '/auth/sign-in', undefined, { email: who.email, password: who.password });

const membersOf = async (id: string) =>
  ((await call('GET', `/projects/${id}`, owner.token)).json() as { members: { userId: string }[] })
    .members;

beforeEach(async () => {
  host = createTestHost();
  owner = await setupOwner(host);
  manager = await seedUser(host.db, owner.workspaceId, 'member');
  projectId = (await call('POST', '/projects', manager.token, { name: 'Return' })).json().id;
});
afterEach(() => host.cleanup());

describe('bringing back a removed person', () => {
  it('a manager sees removed staff and freelancers, but not removed admins', async () => {
    const member = await seedUser(host.db, owner.workspaceId, 'member');
    const guest = await seedUser(host.db, owner.workspaceId, 'guest');
    const admin = await seedUser(host.db, owner.workspaceId, 'admin');
    const active = await seedUser(host.db, owner.workspaceId, 'member');
    for (const p of [member, guest, admin]) removeMember(host.db, p.id);

    const res = await call('GET', `/projects/${projectId}/removed-people`, manager.token);
    expect(res.statusCode).toBe(200);
    const ids = (res.json() as { id: string }[]).map((p) => p.id).sort();
    expect(ids).toEqual([member.id, guest.id].sort());
    expect(ids).not.toContain(active.id);
  });

  it('a removed member comes back onto this project only and can sign in again', async () => {
    const member = await seedUser(host.db, owner.workspaceId, 'member');
    const other = (await call('POST', '/projects', manager.token, { name: 'Other' })).json().id;
    await call('POST', `/projects/${other}/members`, manager.token, {
      userId: member.id,
      role: 'artist',
    });
    removeMember(host.db, member.id);
    expect((await signIn(member)).statusCode).toBe(401);

    const res = await restore({ userId: member.id, role: 'artist' });
    expect(res.statusCode).toBe(201);
    expect((await membersOf(projectId)).map((m) => m.userId)).toContain(member.id);
    expect((await membersOf(other)).map((m) => m.userId)).not.toContain(member.id);
    expect((await signIn(member)).statusCode).toBe(200);
    const left = await call('GET', `/projects/${projectId}/removed-people`, manager.token);
    expect(left.json()).toEqual([]);
  });

  it('a freelancer needs a new end date in the future and can only be an artist', async () => {
    const guest = await seedUser(host.db, owner.workspaceId, 'guest', {
      expiresAt: new Date(Date.now() - DAY),
    });
    removeMember(host.db, guest.id);
    expect((await restore({ userId: guest.id, role: 'artist' })).statusCode).toBe(400);
    expect(
      (await restore({ userId: guest.id, role: 'manager', expiresAt: Date.now() + DAY }))
        .statusCode,
    ).toBe(400);
    const res = await restore({ userId: guest.id, role: 'artist', expiresAt: Date.now() + DAY });
    expect(res.statusCode).toBe(201);
    expect((await signIn(guest)).statusCode).toBe(200);
  });

  it('refuses admins, people who are not removed, and anyone but the project managers', async () => {
    const admin = await seedUser(host.db, owner.workspaceId, 'admin');
    removeMember(host.db, admin.id);
    expect((await restore({ userId: admin.id, role: 'manager' })).statusCode).toBe(404);

    const active = await seedUser(host.db, owner.workspaceId, 'member');
    expect((await restore({ userId: active.id, role: 'artist' })).statusCode).toBe(404);

    const member = await seedUser(host.db, owner.workspaceId, 'member');
    removeMember(host.db, member.id);
    const outsider = await seedUser(host.db, owner.workspaceId, 'member');
    expect((await restore({ userId: member.id, role: 'artist' }, outsider.token)).statusCode).toBe(
      404,
    );
    expect(
      (await call('GET', `/projects/${projectId}/removed-people`, outsider.token)).statusCode,
    ).toBe(404);
  });
});
