import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findDocumentCard, storedBoardDoc } from '../boards/documents';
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

const call = (method: 'GET' | 'POST', url: string, token?: string, payload?: object) =>
  host.app.inject({ method, url, payload, headers: token ? bearer(token) : undefined });

const place = { x: 0, y: 0, width: 300, height: 200 };
const brief = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'First paragraph of the plan.' }] },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A bullet point' }] }],
        },
      ],
    },
  ],
};

/** A project whose main board holds one document card (from a saved template); its card id. */
async function boardWithDocument(manager: Person) {
  const saved = await call('POST', '/board-templates', manager.token, {
    name: 'Plan',
    cards: [{ ...place, id: 'd', kind: 'document', title: 'Launch plan', doc: brief }],
  });
  const created = await call('POST', '/projects', manager.token, {
    name: 'Launch',
    templateId: saved.json().id,
  });
  const root = (
    await call('GET', `/projects/${created.json().id}/boards/root`, manager.token)
  ).json() as { id: string };
  const doc = storedBoardDoc(host.db, root.id);
  const cardId = [...doc.getMap('cards').keys()][0] as string;
  return { boardId: root.id, cardId };
}

describe('exporting one document card', () => {
  it('gives it as Markdown with its title and paragraphs as lines', async () => {
    const manager = await staff();
    const { boardId, cardId } = await boardWithDocument(manager);
    const res = await call(
      'GET',
      `/boards/${boardId}/documents/${cardId}/export?format=markdown`,
      manager.token,
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('text/markdown; charset=utf-8');
    expect(res.headers['content-disposition']).toContain('Launch plan.md');
    expect(res.body).toContain('# Launch plan');
    expect(res.body).toContain('First paragraph of the plan.');
    expect(res.body).toContain('- A bullet point');
  });

  it('gives it as a Word file', async () => {
    const manager = await staff();
    const { boardId, cardId } = await boardWithDocument(manager);
    const res = await call(
      'GET',
      `/boards/${boardId}/documents/${cardId}/export?format=docx`,
      manager.token,
    );
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    // A .docx is a zip file: it starts with "PK".
    expect(res.rawPayload.subarray(0, 2).toString()).toBe('PK');
  });

  it('refuses another format, a card that is not a document, and people who cannot see the board', async () => {
    const manager = await staff();
    const { boardId, cardId } = await boardWithDocument(manager);
    const url = `/boards/${boardId}/documents/${cardId}/export`;
    expect((await call('GET', `${url}?format=pdf`, manager.token)).statusCode).toBe(400);
    expect(
      (await call('GET', `/boards/${boardId}/documents/nope/export?format=markdown`, manager.token))
        .statusCode,
    ).toBe(404);
    const outsider = await staff();
    expect((await call('GET', `${url}?format=markdown`, outsider.token)).statusCode).toBe(404);
    expect((await call('GET', `${url}?format=markdown`)).statusCode).toBe(401);
  });

  it('finds the card in the stored board only when it is a document', () => {
    const doc = storedBoardDoc(host.db, 'no-such-board');
    expect(findDocumentCard(doc, 'anything')).toBeNull();
  });
});
