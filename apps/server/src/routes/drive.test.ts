import { generateKeyPairSync, verify } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { hostSettings } from '@whiteboard/db';
import { readdir } from 'node:fs/promises';

import { bearer, createTestHost, seedUser, setupOwner, type TestHost } from '../test-helpers';

const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const keyJson = {
  type: 'service_account',
  client_email: 'whiteboard@studio-test.iam.gserviceaccount.com',
  private_key: privateKey,
  token_uri: TOKEN_URI,
  project_id: 'ignored-field',
};

let host: TestHost;
let owner: { token: string; workspaceId: string };
let member: { token: string };
let guest: { token: string };
let admin: { token: string };
/** Every call the fake Google received: url and headers. */
let calls: { url: string; headers: Record<string, string>; body?: string }[];
/** When set, the Drive API answers with this status instead of its data. */
let driveFailure: number | null;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The bytes the fake Google received in the last upload. */
let uploadedBytes: string | null;
/** The metadata the Host sent when it opened the last upload. */
let uploadMetadata: { name: string; parents: string[] } | null;

async function fakeGoogle(url: string, init?: RequestInit): Promise<Response> {
  const headers = Object.fromEntries(
    Object.entries((init?.headers ?? {}) as Record<string, string>),
  );
  calls.push({
    url,
    headers,
    body: typeof init?.body === 'string' ? init.body : init?.body?.toString(),
  });
  if (url === TOKEN_URI) return json({ access_token: 'tok-1', expires_in: 3600 });
  if (driveFailure) return json({ error: 'nope' }, driveFailure);
  if (init?.method === 'POST' && url.startsWith('https://www.googleapis.com/drive/v3/files?')) {
    const sent = JSON.parse(String(init.body));
    return json({
      id: 'newfolder',
      name: sent.name,
      mimeType: 'application/vnd.google-apps.folder',
    });
  }
  if (init?.method === 'POST' && url.includes('/upload/drive/v3/files?uploadType=resumable')) {
    uploadMetadata = JSON.parse(String(init.body));
    return new Response('', {
      status: 200,
      headers: { location: 'https://upload.example/session1' },
    });
  }
  if (init?.method === 'PUT' && url === 'https://upload.example/session1') {
    uploadedBytes = await new Response(init.body as ReadableStream).text();
    return json({
      id: 'up1',
      name: 'notes.txt',
      mimeType: 'text/plain',
      size: String(uploadedBytes.length),
    });
  }
  const u = new URL(url);
  if (u.pathname === '/drive/v3/files' && !u.searchParams.has('alt')) {
    const q = u.searchParams.get('q') ?? '';
    if (q.includes('sharedWithMe')) {
      return json({
        files: [
          { id: 'shared-folder', name: 'Studio', mimeType: 'application/vnd.google-apps.folder' },
        ],
      });
    }
    return json({
      files: [
        { id: 'folder9', name: 'Brand', mimeType: 'application/vnd.google-apps.folder' },
        {
          id: 'logo1',
          name: 'logo.png',
          mimeType: 'image/png',
          size: '2048',
          modifiedTime: '2026-12-01T10:00:00Z',
        },
      ],
    });
  }
  if (u.pathname === '/drive/v3/files/logo1' && u.searchParams.get('alt') === 'media') {
    return new Response('PNGDATA', { status: 200, headers: { 'content-type': 'image/png' } });
  }
  if (u.pathname === '/drive/v3/files/doc1') {
    return json({ id: 'doc1', name: 'Notes', mimeType: 'application/vnd.google-apps.document' });
  }
  if (u.pathname === '/drive/v3/files/logo1') {
    return json({ id: 'logo1', name: 'logo.png', mimeType: 'image/png', size: '2048' });
  }
  return json({ error: 'not found' }, 404);
}

const call = (
  method: 'GET' | 'PUT' | 'DELETE' | 'POST',
  url: string,
  token?: string,
  payload?: unknown,
) =>
  host.app.inject({
    method,
    url,
    payload: payload as object,
    headers: token ? bearer(token) : undefined,
  });

beforeEach(async () => {
  host = createTestHost();
  owner = await setupOwner(host);
  member = await seedUser(host.db, owner.workspaceId, 'member');
  admin = await seedUser(host.db, owner.workspaceId, 'admin');
  guest = await seedUser(host.db, owner.workspaceId, 'guest');
  calls = [];
  driveFailure = null;
  uploadedBytes = null;
  uploadMetadata = null;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => fakeGoogle(url, init)),
  );
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await host.cleanup();
});

async function connect() {
  const res = await call('PUT', '/host/drive/key', owner.token, keyJson);
  expect(res.statusCode).toBe(200);
}

describe('Google Drive connection', () => {
  it('is not connected until the owner saves a key', async () => {
    expect((await call('GET', '/host/drive', owner.token)).json()).toEqual({
      connected: false,
      serviceAccountEmail: null,
    });
    expect((await call('GET', '/drive/items', member.token)).statusCode).toBe(409);
  });

  it('the owner saves the key; the answer names the account and never shows the key', async () => {
    const res = await call('PUT', '/host/drive/key', owner.token, keyJson);
    expect(res.json()).toEqual({ connected: true, serviceAccountEmail: keyJson.client_email });
    expect(res.body).not.toContain('PRIVATE KEY');
    expect(existsSync(path.join(host.dataDir, 'google', 'service-account.json'))).toBe(true);
  });

  it('refuses something that is not a service account key, and only the owner may save one', async () => {
    expect((await call('PUT', '/host/drive/key', owner.token, { type: 'user' })).statusCode).toBe(
      400,
    );
    expect((await call('PUT', '/host/drive/key', admin.token, keyJson)).statusCode).toBe(403);
    expect((await call('PUT', '/host/drive/key', member.token, keyJson)).statusCode).toBe(403);
  });

  it('the owner can remove the key, and the Host is disconnected again', async () => {
    await connect();
    const res = await call('DELETE', '/host/drive/key', owner.token);
    expect(res.json().connected).toBe(false);
    expect((await call('GET', '/drive/items', member.token)).statusCode).toBe(409);
  });

  it('signs in with a JWT that Google can check against the key', async () => {
    await connect();
    await call('GET', '/drive/items', member.token);
    const tokenCall = calls.find((c) => c.url === TOKEN_URI)!;
    const form = new URLSearchParams(tokenCall.body);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [header, claims, signature] = form.get('assertion')!.split('.');
    const valid = verify(
      'RSA-SHA256',
      Buffer.from(`${header}.${claims}`),
      publicKey,
      Buffer.from(signature!, 'base64url'),
    );
    expect(valid).toBe(true);
    const payload = JSON.parse(Buffer.from(claims!, 'base64url').toString());
    expect(payload).toMatchObject({
      iss: keyJson.client_email,
      aud: TOKEN_URI,
      scope: 'https://www.googleapis.com/auth/drive',
    });
  });

  it('reuses one access token for later calls', async () => {
    await connect();
    await call('GET', '/drive/items', member.token);
    await call('GET', '/drive/items', member.token);
    expect(calls.filter((c) => c.url === TOKEN_URI)).toHaveLength(1);
  });

  it('the owner can test the key: how many items are shared with the account', async () => {
    await connect();
    expect((await call('POST', '/host/drive/test', owner.token)).json()).toEqual({
      sharedItems: 1,
    });
  });
});

describe('browsing and viewing Drive files', () => {
  beforeEach(connect);

  it('lists the shared folders at the top, and a folder’s items in it, folders first', async () => {
    const top = await call('GET', '/drive/items', member.token);
    expect(top.json()).toMatchObject({
      folderId: null,
      items: [{ id: 'shared-folder', name: 'Studio' }],
    });

    const inside = await call('GET', '/drive/items?folderId=folder9', admin.token);
    expect(inside.statusCode).toBe(200);
    expect(inside.json().items.map((i: { name: string }) => i.name)).toEqual(['Brand', 'logo.png']);
    const queries = calls.map((c) => new URL(c.url).searchParams.get('q'));
    expect(queries).toContain("'folder9' in parents and trashed = false");
    expect(calls.at(-1)!.headers.authorization).toBe('Bearer tok-1');
  });

  it('a folder id that is not a Google id is refused before it reaches Google', async () => {
    const res = await call(
      'GET',
      "/drive/items?folderId=x'%20or%20name%20contains%20'a",
      member.token,
    );
    expect(res.statusCode).toBe(400);
    expect(calls.some((c) => c.url.includes('/drive/v3/files?'))).toBe(false);
  });

  it('members and admins see the Drive, guests and people who are signed out do not', async () => {
    expect((await call('GET', '/drive/items', admin.token)).statusCode).toBe(200);
    expect((await call('GET', '/drive/items', guest.token)).statusCode).toBe(403);
    expect((await call('GET', '/drive/items')).statusCode).toBe(401);
  });

  it('a file’s details, and its bytes, come through the Host', async () => {
    const meta = await call('GET', '/drive/files/logo1', member.token);
    expect(meta.json()).toMatchObject({
      id: 'logo1',
      name: 'logo.png',
      mimeType: 'image/png',
      size: 2048,
    });

    const bytes = await call('GET', '/drive/files/logo1/content', member.token);
    expect(bytes.statusCode).toBe(200);
    expect(bytes.body).toBe('PNGDATA');
    expect(bytes.headers['content-type']).toBe('image/png');
    expect(bytes.headers['cache-control']).toBe('private, no-store');
  });

  it('a Google Doc has no bytes to show, so it is refused', async () => {
    const res = await call('GET', '/drive/files/doc1/content', member.token);
    expect(res.statusCode).toBe(415);
  });

  it('when Google refuses, the Host says so without showing the key', async () => {
    driveFailure = 403;
    const res = await call('GET', '/drive/items', member.token);
    expect(res.statusCode).toBe(502);
    expect(res.json().message).toBe('Google Drive refused the request (403)');
    expect(res.body).not.toContain('PRIVATE KEY');
  });
});

describe('creating folders and uploading files', () => {
  beforeEach(connect);

  const multipartBody = (content: string) => {
    const boundary = 'wb-test-boundary';
    const body =
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="file"; filename="notes.txt"\r\n' +
      'Content-Type: text/plain\r\n\r\n' +
      `${content}\r\n--${boundary}--\r\n`;
    return { body, contentType: `multipart/form-data; boundary=${boundary}` };
  };

  const upload = (token: string, folderId: string, content: string) => {
    const { body, contentType } = multipartBody(content);
    return host.app.inject({
      method: 'POST',
      url: `/drive/files?folderId=${folderId}`,
      headers: { ...bearer(token), 'content-type': contentType },
      payload: body,
    });
  };

  it('a member creates a folder inside a folder, and it comes back as a folder', async () => {
    const res = await call('POST', '/drive/folders', member.token, {
      parentId: 'folder9',
      name: 'Week 1',
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      id: 'newfolder',
      name: 'Week 1',
      mimeType: 'application/vnd.google-apps.folder',
    });
    const sent = calls.find(
      (c) =>
        c.url.startsWith('https://www.googleapis.com/drive/v3/files?') &&
        c.body?.includes('Week 1'),
    );
    expect(JSON.parse(sent!.body!).parents).toEqual(['folder9']);
  });

  it('refuses a folder without a name or with a bad parent id', async () => {
    expect(
      (await call('POST', '/drive/folders', member.token, { parentId: 'folder9', name: '  ' }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call('POST', '/drive/folders', member.token, { parentId: "x' or 'a", name: 'Bad' }))
        .statusCode,
    ).toBe(400);
  });

  it('guests cannot create folders or upload', async () => {
    expect(
      (await call('POST', '/drive/folders', guest.token, { parentId: 'folder9', name: 'No' }))
        .statusCode,
    ).toBe(403);
    expect((await upload(guest.token, 'folder9', 'nope')).statusCode).toBe(403);
  });

  it('uploads a file into a folder: the name and folder go up first, then the bytes', async () => {
    const res = await upload(member.token, 'folder9', 'hello drive');
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ id: 'up1', name: 'notes.txt', mimeType: 'text/plain' });
    expect(uploadMetadata).toEqual({ name: 'notes.txt', parents: ['folder9'] });
    expect(uploadedBytes).toBe('hello drive');
    const start = calls.find((c) => c.url.includes('uploadType=resumable'))!;
    expect(start.headers['x-upload-content-length']).toBe('11');
  });

  it('leaves no temporary copy of the upload on the Host', async () => {
    await upload(member.token, 'folder9', 'temporary');
    expect(await readdir(path.join(host.dataDir, 'tmp'))).toEqual([]);
  });

  it('refuses an upload over the Host limit and sends nothing to Google', async () => {
    host.db.insert(hostSettings).values({ key: 'maxUploadBytes', value: 5 }).run();
    const res = await upload(member.token, 'folder9', 'far too long for the limit');
    expect(res.statusCode).toBe(413);
    expect(calls.some((c) => c.url.includes('uploadType=resumable'))).toBe(false);
    expect(await readdir(path.join(host.dataDir, 'tmp'))).toEqual([]);
  });

  it('refuses an upload without a folder, before reading the file', async () => {
    const { body, contentType } = multipartBody('x');
    const res = await host.app.inject({
      method: 'POST',
      url: '/drive/files',
      headers: { ...bearer(member.token), 'content-type': contentType },
      payload: body,
    });
    expect(res.statusCode).toBe(400);
  });
});
