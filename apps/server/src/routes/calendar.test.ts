import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

let host: TestHost;
let manager: { token: string; id: string };
let artist: { token: string; id: string };
let outsider: { token: string; id: string };
let projectId: string;

beforeEach(async () => {
  host = createTestHost();
  const owner = await setupOwner(host);
  const people = async (role: 'member' | 'guest') => {
    const p = await seedUser(host.db, owner.workspaceId, role);
    return { token: p.token, id: p.id };
  };
  manager = await people('member');
  artist = await people('guest');
  outsider = await people('member');
  const call = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
    host.app.inject({ method, url, payload, headers: bearer(token) });
  projectId = (await call('POST', '/projects', manager.token, { name: 'Brand, Inc.' })).json().id;
  await call('POST', `/projects/${projectId}/members`, manager.token, {
    userId: artist.id,
    role: 'artist',
  });
  // Two tasks with a due date (one assigned to the artist), one without a date.
  await call('POST', `/projects/${projectId}/tasks`, manager.token, {
    title: 'Logo concepts',
    dueAt: Date.UTC(2026, 11, 5, 17),
    assigneeIds: [artist.id],
  });
  await call('POST', `/projects/${projectId}/tasks`, manager.token, {
    title: 'Poster',
    dueAt: Date.UTC(2026, 11, 6, 17),
  });
  await call('POST', `/projects/${projectId}/tasks`, manager.token, { title: 'No date yet' });
});
afterEach(() => host.cleanup());

describe('calendar export', () => {
  it('gives the project tasks that have a due date as a calendar file', async () => {
    const res = await host.app.inject({
      method: 'GET',
      url: `/projects/${projectId}/tasks.ics`,
      headers: bearer(manager.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.headers['content-disposition']).toBe('attachment; filename="Brand_ Inc.-tasks.ics"');
    const body = res.body.replace(/\r\n /g, '');
    expect(body.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(body).toContain('SUMMARY:Logo concepts');
    expect(body).toContain('SUMMARY:Poster');
    expect(body).not.toContain('No date yet');
    expect(body).toContain('Assigned to: nobody');
  });

  it('gives the same tasks to a member of the project, and nothing to someone outside it', async () => {
    const member = await host.app.inject({
      method: 'GET',
      url: `/projects/${projectId}/tasks.ics`,
      headers: bearer(artist.token),
    });
    expect(member.statusCode).toBe(200);
    expect(member.body).toContain('SUMMARY:Logo concepts');

    const stranger = await host.app.inject({
      method: 'GET',
      url: `/projects/${projectId}/tasks.ics`,
      headers: bearer(outsider.token),
    });
    expect(stranger.statusCode).toBe(404);
  });

  it('gives each person their own open tasks as a calendar file', async () => {
    const mine = await host.app.inject({
      method: 'GET',
      url: '/me/tasks.ics',
      headers: bearer(artist.token),
    });
    expect(mine.statusCode).toBe(200);
    expect(mine.headers['content-disposition']).toBe(
      'attachment; filename="whiteboard-my-tasks.ics"',
    );
    expect(mine.body.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(mine.body).toContain('SUMMARY:Logo concepts');
    expect(mine.body).toContain('X-WR-CALNAME:My tasks');
  });

  it('needs a sign-in', async () => {
    const res = await host.app.inject({ method: 'GET', url: '/me/tasks.ics' });
    expect(res.statusCode).toBe(401);
  });
});
