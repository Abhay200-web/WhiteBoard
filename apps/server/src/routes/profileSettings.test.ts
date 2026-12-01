import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

type Person = Awaited<ReturnType<typeof seedUser>>;

let host: TestHost;
let member: Person;
let guest: Person;

const call = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  token?: string,
  payload?: object,
) => host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const place = { x: 0, y: 0, width: 200, height: 100 };

beforeEach(async () => {
  host = createTestHost();
  const setup = await setupOwner(host);
  member = await seedUser(host.db, setup.workspaceId, 'member');
  guest = await seedUser(host.db, setup.workspaceId, 'guest');
});
afterEach(() => host.cleanup());

describe('profile: name and email', () => {
  it('changes the name and the sign-in email, lower-cased', async () => {
    const res = await call('PATCH', '/auth/me', member.token, {
      name: ' Mia Rossi ',
      email: 'Mia.Rossi@Studio.Test',
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'Mia Rossi', email: 'mia.rossi@studio.test' });
    expect((await call('GET', '/auth/me', member.token)).json()).toMatchObject({
      name: 'Mia Rossi',
      email: 'mia.rossi@studio.test',
    });
  });

  it('keeps the email when it is left out, and keeps my own email when I send it again', async () => {
    const before = (await call('GET', '/auth/me', member.token)).json().email as string;
    await call('PATCH', '/auth/me', member.token, { name: 'Renamed' });
    expect((await call('GET', '/auth/me', member.token)).json().email).toBe(before);
    expect(
      (await call('PATCH', '/auth/me', member.token, { name: 'Renamed', email: before }))
        .statusCode,
    ).toBe(200);
  });

  it('refuses an email another person already uses, and keeps the old one', async () => {
    const before = (await call('GET', '/auth/me', member.token)).json().email as string;
    const res = await call('PATCH', '/auth/me', member.token, {
      name: 'Mia',
      email: (await call('GET', '/auth/me', guest.token)).json().email,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('email_taken');
    expect((await call('GET', '/auth/me', member.token)).json().email).toBe(before);
  });

  it('refuses a name that is blank or an invalid email', async () => {
    expect((await call('PATCH', '/auth/me', member.token, { name: '  ' })).statusCode).toBe(400);
    expect(
      (await call('PATCH', '/auth/me', member.token, { name: 'Mia', email: 'not-an-email' }))
        .statusCode,
    ).toBe(400);
  });
});

describe('board settings: the template a new board starts from', () => {
  it('starts as a blank board, and accepts a built-in template for everyone', async () => {
    expect((await call('GET', '/me/board-settings', member.token)).json()).toEqual({
      defaultTemplateId: null,
    });
    const put = await call('PUT', '/me/board-settings', guest.token, {
      defaultTemplateId: 'builtin:moodboard',
    });
    expect(put.statusCode).toBe(200);
    expect((await call('GET', '/me/board-settings', guest.token)).json()).toEqual({
      defaultTemplateId: 'builtin:moodboard',
    });
    // Someone else's choice is their own.
    expect((await call('GET', '/me/board-settings', member.token)).json()).toEqual({
      defaultTemplateId: null,
    });
  });

  it('accepts a saved template for a member, and refuses one that does not exist', async () => {
    const saved = await call('POST', '/board-templates', member.token, {
      name: 'Pitch',
      cards: [{ ...place, id: 'a', kind: 'note', text: 'Opening line' }],
    });
    const id = saved.json().id as string;
    expect(
      (await call('PUT', '/me/board-settings', member.token, { defaultTemplateId: id })).statusCode,
    ).toBe(200);
    expect((await call('GET', '/me/board-settings', member.token)).json()).toEqual({
      defaultTemplateId: id,
    });
    const missing = await call('PUT', '/me/board-settings', member.token, {
      defaultTemplateId: 'no-such-template',
    });
    expect(missing.statusCode).toBe(404);
  });

  it('refuses a guest a saved template, since guests cannot see those', async () => {
    const saved = await call('POST', '/board-templates', member.token, {
      name: 'Pitch',
      cards: [{ ...place, id: 'a', kind: 'note', text: 'Opening line' }],
    });
    const res = await call('PUT', '/me/board-settings', guest.token, {
      defaultTemplateId: saved.json().id,
    });
    expect(res.statusCode).toBe(404);
  });

  it('reads a template deleted since it was chosen as a blank board', async () => {
    const saved = await call('POST', '/board-templates', member.token, {
      name: 'Pitch',
      cards: [{ ...place, id: 'a', kind: 'note', text: 'Opening line' }],
    });
    const id = saved.json().id as string;
    await call('PUT', '/me/board-settings', member.token, { defaultTemplateId: id });
    await call('DELETE', `/board-templates/${id}`, member.token);
    expect((await call('GET', '/me/board-settings', member.token)).json()).toEqual({
      defaultTemplateId: null,
    });
  });

  it('turns signed-out callers away', async () => {
    expect((await call('GET', '/me/board-settings')).statusCode).toBe(401);
    expect(
      (await call('PUT', '/me/board-settings', undefined, { defaultTemplateId: null })).statusCode,
    ).toBe(401);
  });
});
