import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { mkdir, rename, rm } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

import type { LinkPicture, LinkPreview } from '@whiteboard/core';
import sharp from 'sharp';

import { fileExists, filesRoot } from '../files/storage';

/** The preview could not be made; the message is safe to show the person who pasted the link. */
export class LinkPreviewError extends Error {}

const TIMEOUT_MS = 5000;
const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;
/** A page's picture: at most this many bytes downloaded, kept at most this wide (2x a card). */
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
const PICTURE_WIDTH = 608;
/** A small file can still claim a huge size; sharp refuses pictures with more pixels than this. */
const MAX_PICTURE_PIXELS = 40_000_000;

/**
 * True for addresses on this computer or the office network (or otherwise not public). A link
 * preview must never reach these: it would let anyone with a link probe the Host's own network.
 */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7)); // IPv4 written as IPv6
    return (
      v === '::' ||
      v === '::1' ||
      /^f[cd]/.test(v) || // unique local
      /^fe[89ab]/.test(v) || // link local
      v.startsWith('ff') // multicast
    );
  }
  return true; // not an address at all
}

/** Throws unless every address the host name resolves to is public. */
async function assertPublicHost(hostname: string) {
  const literal = hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(literal)
    ? [{ address: literal }]
    : await lookup(hostname, { all: true }).catch(() => []);
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new LinkPreviewError('That address is not a public web page');
  }
}

const decode = (text: string) =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

/** Title, description and picture address from a page's HTML: Open Graph tags first. */
export function parseMeta(html: string): { title: string; description: string; image: string } {
  const head = html.slice(0, 200_000);
  const meta = (name: string) => {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${name}["']`,
      'i',
    );
    const m = re.exec(head);
    return m ? decode(m[1] ?? m[2] ?? '') : '';
  };
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head);
  const title = meta('og:title') || (titleTag ? decode(titleTag[1]!) : '');
  const description = meta('og:description') || meta('description');
  const image = meta('og:image') || meta('twitter:image');
  return { title: title.slice(0, 300), description: description.slice(0, 1000), image };
}

/** Fetches a public address. Follows a few redirects, each re-checked. */
async function fetchPublic(raw: string, accept: string): Promise<{ url: URL; res: Response }> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LinkPreviewError('That is not a web address');
  }
  for (let hops = 0; ; hops++) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new LinkPreviewError('Only web addresses (http or https) can be previewed');
    }
    if (url.username || url.password)
      throw new LinkPreviewError('Addresses with a login are not allowed');
    await assertPublicHost(url.hostname);

    let res: Response;
    try {
      res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept, 'user-agent': 'Whiteboard link preview' },
      });
    } catch {
      throw new LinkPreviewError('The page did not answer');
    }

    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hops >= MAX_REDIRECTS) throw new LinkPreviewError('Too many redirects');
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) throw new LinkPreviewError(`The page answered with ${res.status}`);
    return { url, res };
  }
}

/**
 * Fetches a public page and returns its title, description and picture. The picture is kept on
 * the Host (`savePicture`); a page whose picture cannot be read still gets a card, without one.
 */
export async function previewLink(raw: string, dataDir: string): Promise<LinkPreview> {
  const { url, res } = await fetchPublic(raw, 'text/html');
  if (!(res.headers.get('content-type') ?? '').includes('text/html')) {
    throw new LinkPreviewError('That address is not a web page');
  }
  const html = new TextDecoder().decode(await readCapped(res, MAX_BYTES));
  const { image, ...meta } = parseMeta(html);
  const picture = image ? await savePicture(image, url, dataDir).catch(() => null) : null;
  return { url: url.toString(), ...meta, picture };
}

/** Where a link card's picture is kept: inside the files folder, so backups include it. */
export function linkPicturePath(dataDir: string, key: string): string {
  return path.join(filesRoot(dataDir), 'link-pictures', `${key}.webp`);
}

/** Downloads a page's picture once (named by its address) and keeps a small WebP copy. */
async function savePicture(image: string, page: URL, dataDir: string): Promise<LinkPicture> {
  const address = new URL(image, page).toString();
  const key = createHash('sha256').update(address).digest('hex');
  const file = linkPicturePath(dataDir, key);
  if (await fileExists(file)) {
    const { width, height } = await sharp(file).metadata();
    return { key, width: width!, height: height! };
  }
  const { res } = await fetchPublic(address, 'image/*');
  if (!(res.headers.get('content-type') ?? '').startsWith('image/')) {
    throw new LinkPreviewError('That address is not a picture');
  }
  const bytes = await readCapped(res, MAX_PICTURE_BYTES + 1);
  if (bytes.length > MAX_PICTURE_BYTES) throw new LinkPreviewError('The picture is too large');
  return { key, ...(await storeLinkPicture(dataDir, key, bytes)) };
}

/**
 * Re-draws a downloaded picture as WebP, at most `PICTURE_WIDTH` wide and twice as tall, so only
 * something sharp can decode is ever kept. Written to a temp file first, then moved in place.
 */
export async function storeLinkPicture(dataDir: string, key: string, bytes: Buffer) {
  const file = linkPicturePath(dataDir, key);
  const tmp = path.join(filesRoot(dataDir), 'tmp', randomUUID());
  await mkdir(path.dirname(tmp), { recursive: true });
  await mkdir(path.dirname(file), { recursive: true });
  try {
    const { width, height } = await sharp(bytes, { limitInputPixels: MAX_PICTURE_PIXELS })
      .rotate()
      .resize(PICTURE_WIDTH, PICTURE_WIDTH * 2, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(tmp);
    await rename(tmp, file);
    return { width, height };
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Reads at most `max` bytes of the body (a little more when the last piece crosses it). */
async function readCapped(res: Response, max: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel();
  return Buffer.concat(chunks);
}
