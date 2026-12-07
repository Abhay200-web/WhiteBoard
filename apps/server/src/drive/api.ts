import { createSign } from 'node:crypto';

import type { DriveKey } from '@whiteboard/core';

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
/** Full Drive access, so the service account can read and write the folders shared with it. */
const SCOPE = 'https://www.googleapis.com/auth/drive';
/** Google ids are letters, digits, '-' and '_'. Anything else never reaches a query. */
const ID = /^[A-Za-z0-9_-]{1,200}$/;
/** Whether a string can be a Google Drive id (checked before it reaches a query or a URL). */
export const isDriveId = (id: string) => ID.test(id);

/** A failed call to Google. The message is safe to show; it never contains the key. */
export class DriveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size: number | null;
  modifiedAt: string | null;
}

export const isFolder = (item: Pick<DriveItem, 'mimeType'>) =>
  item.mimeType === 'application/vnd.google-apps.folder';

const base64url = (value: Buffer | string) => Buffer.from(value).toString('base64url');

/** The signed assertion that exchanges for an access token (OAuth 2.0 JWT bearer grant). */
export function signAssertion(key: DriveKey, nowMs: number): string {
  const iat = Math.floor(nowMs / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: key.client_email,
      scope: SCOPE,
      aud: key.token_uri,
      iat,
      exp: iat + 3600,
    }),
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${signer.sign(key.private_key).toString('base64url')}`;
}

/**
 * A client for the Drive API as the service account. Access tokens are kept until shortly before
 * they expire. `fetchFn` and `now` are injected so tests run without Google.
 */
export function createDriveClient(key: DriveKey, { fetchFn = fetch, now = () => Date.now() } = {}) {
  let token: { value: string; expiresAt: number } | null = null;

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt > now()) return token.value;
    const res = await fetchFn(key.token_uri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: signAssertion(key, now()),
      }),
    });
    if (!res.ok) throw new DriveError(502, 'Google did not accept the Host’s key');
    const body = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expiresAt: now() + (body.expires_in - 60) * 1000 };
    return token.value;
  }

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetchFn(url, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${await accessToken()}`,
      },
    });
    if (!res.ok) throw new DriveError(502, `Google Drive refused the request (${res.status})`);
    return res;
  }

  /** Creates a folder inside `parentId`. */
  async function createFolder(parentId: string, name: string): Promise<DriveItem> {
    if (!ID.test(parentId)) throw new DriveError(400, 'That folder id is not valid');
    const params = new URLSearchParams({ fields: FIELDS, supportsAllDrives: 'true' });
    const res = await call(`${DRIVE}/files?${params}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
    });
    return toItem((await res.json()) as RawFile);
  }

  /**
   * Uploads a file into `parentId` as a resumable upload. The bytes are sent as one stream, so a
   * large file is not held in memory. The Host knows the size before it starts.
   */
  async function uploadFile(
    parentId: string,
    name: string,
    mimeType: string,
    size: number,
    body: ReadableStream<Uint8Array>,
  ): Promise<DriveItem> {
    if (!ID.test(parentId)) throw new DriveError(400, 'That folder id is not valid');
    const start = await call(
      `${UPLOAD}/files?${new URLSearchParams({ uploadType: 'resumable', supportsAllDrives: 'true', fields: FIELDS })}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-upload-content-type': mimeType,
          'x-upload-content-length': String(size),
        },
        body: JSON.stringify({ name, parents: [parentId] }),
      },
    );
    const location = start.headers.get('location');
    if (!location) throw new DriveError(502, 'Google Drive did not open the upload');
    const sent = await call(location, {
      method: 'PUT',
      headers: { 'content-type': mimeType, 'content-length': String(size) },
      body,
      duplex: 'half',
    } as RequestInit);
    return toItem((await sent.json()) as RawFile);
  }

  const FIELDS = 'id,name,mimeType,size,modifiedTime';

  const client = {
    createFolder,
    uploadFile,
    /** Items in a folder, or in everything shared with the service account when `folderId` is omitted. */
    async listItems(folderId?: string): Promise<DriveItem[]> {
      if (folderId !== undefined && !ID.test(folderId)) {
        throw new DriveError(400, 'That folder id is not valid');
      }
      const q = folderId
        ? `'${folderId}' in parents and trashed = false`
        : 'sharedWithMe = true and trashed = false';
      const items: DriveItem[] = [];
      let pageToken: string | undefined;
      // A folder holds at most a few hundred items in practice; stop after ten pages anyway.
      for (let page = 0; page < 10; page++) {
        const params = new URLSearchParams({
          q,
          fields: `files(${FIELDS}),nextPageToken`,
          pageSize: '200',
          orderBy: 'folder,name',
          supportsAllDrives: 'true',
          includeItemsFromAllDrives: 'true',
        });
        if (pageToken) params.set('pageToken', pageToken);
        const body = (await (await call(`${DRIVE}/files?${params}`)).json()) as {
          files: RawFile[];
          nextPageToken?: string;
        };
        items.push(...body.files.map(toItem));
        pageToken = body.nextPageToken;
        if (!pageToken) break;
      }
      return items;
    },

    async getItem(id: string): Promise<DriveItem> {
      if (!ID.test(id)) throw new DriveError(400, 'That file id is not valid');
      const params = new URLSearchParams({ fields: FIELDS, supportsAllDrives: 'true' });
      const body = (await (await call(`${DRIVE}/files/${id}?${params}`)).json()) as RawFile;
      return toItem(body);
    },

    /** The file's bytes, as a stream. Google Docs, Sheets and the like have no bytes to download. */
    async openContent(
      id: string,
    ): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string }> {
      if (!ID.test(id)) throw new DriveError(400, 'That file id is not valid');
      const meta = await client.getItem(id);
      if (meta.mimeType.startsWith('application/vnd.google-apps.')) {
        throw new DriveError(415, 'Google Docs files cannot be shown here; open them in Drive');
      }
      const params = new URLSearchParams({ alt: 'media', supportsAllDrives: 'true' });
      const res = await call(`${DRIVE}/files/${id}?${params}`);
      if (!res.body) throw new DriveError(502, 'Google Drive sent no content');
      return { stream: res.body, contentType: meta.mimeType };
    },
  };
  return client;
}

export type DriveClient = ReturnType<typeof createDriveClient>;

interface RawFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
}

function toItem(file: RawFile): DriveItem {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: file.size === undefined ? null : Number(file.size),
    modifiedAt: file.modifiedTime ?? null,
  };
}
