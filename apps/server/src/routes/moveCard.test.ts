import { boardUpdates } from '@whiteboard/db';
import { asc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

let host: TestHost;
let owner: { token: string; workspaceId: string };
beforeEach(async () => {
  host = createTestHost();
  owner = await setupOwner(host);
});
afterEach(() => host.cleanup());

const call = (method: 'GET' | 'POST', url: string, token: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: bearer(token) });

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

/** A main board that starts from the Brief template, with one child board. */
async function boards() {
  const manager = await seedUser(host.db, owner.workspaceId, 'member');
  const project = await call('POST', '/projects', manager.token, {
    name: 'Brand',
    templateId: 'builtin:brief',
  });
  const url = `/projects/${project.json().id as string}/boards/root`;
  const root = (await call('GET', url, manager.token)).json().id as string;
  const child = await call('POST', `/boards/${root}/boards`, manager.token, { title: 'Ideas' });
  const cardId = storedCards(root)[0]!.id as string;
  return { manager, root, child: child.json().id as string, cardId };
}

const move = (token: string, from: string, cardId: string, to: string) =>
  call('POST', `/boards/${from}/cards/${cardId}/move`, token, { boardId: to });

describe('moving a card to another board', () => {
  it('puts it in the Unsorted inbox of a child board, and back to the parent', async () => {
    const { manager, root, child, cardId } = await boards();
    const before = storedCards(root).length;

    expect((await move(manager.token, root, cardId, child)).statusCode).toBe(204);
    expect(storedCards(root)).toHaveLength(before - 1);
    expect(storedCards(child)).toEqual([expect.objectContaining({ id: cardId, unsorted: true })]);

    expect((await move(manager.token, child, cardId, root)).statusCode).toBe(204);
    expect(storedCards(child)).toHaveLength(0);
    expect(storedCards(root)).toHaveLength(before);
  });

  it('refuses outsiders, boards that are not next to this one and unknown cards', async () => {
    const { manager, root, child, cardId } = await boards();
    const outsider = await seedUser(host.db, owner.workspaceId, 'member');
    const other = await boards();

    expect((await move(outsider.token, root, cardId, child)).statusCode).toBe(404);
    expect((await move(manager.token, root, cardId, other.child)).statusCode).toBe(404);
    expect((await move(manager.token, root, cardId, root)).statusCode).toBe(404);
    expect((await move(manager.token, root, 'nope', child)).statusCode).toBe(404);
    expect((await move(manager.token, root, cardId, '')).statusCode).toBe(400);
    expect(storedCards(child)).toHaveLength(0);
  });
});
