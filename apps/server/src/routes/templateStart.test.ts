import { boardUpdates } from '@whiteboard/db';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { BUILT_IN_TEMPLATES } from '../boards/templates';
import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

let host: TestHost;
let owner: { token: string; workspaceId: string };
beforeEach(async () => {
  host = createTestHost();
  owner = await setupOwner(host);
});
afterEach(() => host.cleanup());

type Person = Awaited<ReturnType<typeof seedUser>>;
const staff = (role: 'admin' | 'member' | 'guest' = 'member') =>
  seedUser(host.db, owner.workspaceId, role);

const call = (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  token?: string,
  payload?: object,
) => host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const place = { x: 0, y: 0, width: 200, height: 100 };

/** The cards in a board's stored document, as plain objects. */
function storedCards(boardId: string) {
  const doc = new Y.Doc();
  const rows = host.db
    .select({ data: boardUpdates.data })
    .from(boardUpdates)
    .where(eq(boardUpdates.boardId, boardId))
    .orderBy(asc(boardUpdates.id))
    .all();
  for (const row of rows) Y.applyUpdate(doc, new Uint8Array(row.data));
  return [...doc.getMap<Y.Map<unknown>>('cards').values()].map(
    (m) => m.toJSON() as Record<string, unknown>,
  );
}

/** A project led by `manager`, created with `templateId` (or blank), and its root board's id. */
async function projectWithRoot(manager: Person, templateId?: string) {
  const created = await call('POST', '/projects', manager.token, {
    name: 'Brand',
    ...(templateId && { templateId }),
  });
  const projectId = created.json().id as string;
  const root = (await call('GET', `/projects/${projectId}/boards/root`, manager.token)).json();
  return { projectId, rootId: (root as { id: string }).id };
}

describe('a new project starts its main board from a template', () => {
  it('opens with the template cards, and a blank project has none', async () => {
    const manager = await staff();
    const brief = BUILT_IN_TEMPLATES.find((t) => t.id === 'builtin:brief')!;
    const { rootId } = await projectWithRoot(manager, 'builtin:brief');
    expect(storedCards(rootId).map((c) => c.kind)).toEqual(brief.cards.map((c) => c.kind));

    const blank = await projectWithRoot(manager);
    expect(storedCards(blank.rootId)).toEqual([]);
  });

  it('refuses an unknown template and creates no project', async () => {
    const manager = await staff();
    const res = await call('POST', '/projects', manager.token, {
      name: 'Brand',
      templateId: 'no-such-template',
    });
    expect(res.statusCode).toBe(404);
    const list = (await call('GET', '/projects', manager.token)).json();
    expect(list).toEqual([]);
  });
});

describe('applying a template to an existing board', () => {
  it('replaces the cards and keeps the child boards', async () => {
    const manager = await staff();
    const { rootId } = await projectWithRoot(manager, 'builtin:moodboard');
    const child = (
      await call('POST', `/boards/${rootId}/boards`, manager.token, { title: 'Refs', ...place })
    ).json() as { id: string };

    const brief = BUILT_IN_TEMPLATES.find((t) => t.id === 'builtin:brief')!;
    const res = await call('POST', `/boards/${rootId}/apply-template`, manager.token, {
      templateId: 'builtin:brief',
    });
    expect(res.statusCode).toBe(204);
    expect(storedCards(rootId).map((c) => c.kind)).toEqual(brief.cards.map((c) => c.kind));

    const detail = (await call('GET', `/boards/${rootId}`, manager.token)).json() as {
      items: { childBoardId: string | null }[];
    };
    expect(detail.items.map((i) => i.childBoardId)).toContain(child.id);
  });

  it('refuses an unknown template, a saved template a guest cannot see, and outsiders', async () => {
    const manager = await staff();
    const { rootId } = await projectWithRoot(manager);
    const unknown = await call('POST', `/boards/${rootId}/apply-template`, manager.token, {
      templateId: 'no-such-template',
    });
    expect(unknown.statusCode).toBe(404);

    const saved = await call('POST', '/board-templates', manager.token, {
      name: 'Pitch',
      cards: [{ ...place, id: 'a', kind: 'note', text: 'Opening line' }],
    });
    const guest = await staff('guest');
    const hidden = await call('POST', `/boards/${rootId}/apply-template`, guest.token, {
      templateId: saved.json().id,
    });
    expect(hidden.statusCode).toBe(404);

    const outsider = await staff();
    const outside = await call('POST', `/boards/${rootId}/apply-template`, outsider.token, {
      templateId: 'builtin:brief',
    });
    expect(outside.statusCode).toBe(404);
  });
});

describe('renaming a saved template', () => {
  it('is allowed to whoever saved it and to admins, and refused to others', async () => {
    const maker = await staff();
    const saved = await call('POST', '/board-templates', maker.token, {
      name: 'Pitch',
      cards: [{ ...place, id: 'a', kind: 'note', text: 'Opening line' }],
    });
    const id = saved.json().id as string;

    const renamed = await call('PATCH', `/board-templates/${id}`, maker.token, {
      name: '  Client pitch ',
    });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ id, name: 'Client pitch' });

    const other = await staff();
    const refused = await call('PATCH', `/board-templates/${id}`, other.token, { name: 'Mine' });
    expect(refused.statusCode).toBe(403);

    const admin = await staff('admin');
    const allowed = await call('PATCH', `/board-templates/${id}`, admin.token, {
      name: 'Admin name',
    });
    expect(allowed.json().name).toBe('Admin name');
  });

  it('refuses a blank name, an unknown template and a guest', async () => {
    const maker = await staff();
    const saved = await call('POST', '/board-templates', maker.token, {
      name: 'Pitch',
      cards: [{ ...place, id: 'a', kind: 'note', text: 'Opening line' }],
    });
    const id = saved.json().id as string;
    expect(
      (await call('PATCH', `/board-templates/${id}`, maker.token, { name: '  ' })).statusCode,
    ).toBe(400);
    expect(
      (await call('PATCH', '/board-templates/nope', maker.token, { name: 'X' })).statusCode,
    ).toBe(404);
    const guest = await staff('guest');
    expect(
      (await call('PATCH', `/board-templates/${id}`, guest.token, { name: 'X' })).statusCode,
    ).toBe(403);
  });
});
