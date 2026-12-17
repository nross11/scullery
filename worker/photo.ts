// Source photos for imports: fetch the candidates, let Haiku pick one (or none), and keep a copy in R2.
// We keep our own copy because Instagram and TikTok image links stop working after a while.

import type { Env } from './types';
import { aiEnabled, aiPickPhoto, type ImageInput } from './ai';
import type { PhotoPick } from '../shared/photoCandidates';
import { id } from './util';
import { imageSize } from '../shared/photoCandidates';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
// Claude takes images up to 5 MB once base64-encoded.
const MAX_BYTES = 3_700_000;
// Anything smaller is an icon or a tiny thumbnail, not a cover photo.
const MIN_BYTES = 8_000;
// Below this width a photo looks blurry across a phone screen. Used only as a last resort.
const MIN_WIDTH = 300;

export function sniffImage(b: Uint8Array): ImageInput['mediaType'] | null {
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49) return 'image/gif';
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export function toBase64(buf: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

export interface Fetched { bytes: Uint8Array; mediaType: ImageInput['mediaType']; width: number; height: number }

async function fetchImage(url: string): Promise<Fetched | null> {
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'image/webp,image/jpeg,image/png,image/*' }, redirect: 'follow' });
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < MIN_BYTES || bytes.byteLength > MAX_BYTES) return null;
    const mediaType = sniffImage(bytes);
    // GIFs are usually animations or stickers, not cover photos.
    if (!mediaType || mediaType === 'image/gif') return null;
    const size = imageSize(bytes);
    console.log('photo candidate', url.slice(0, 90), JSON.stringify(size));
    if (!size || size.width < MIN_WIDTH) return null;
    return { bytes, mediaType, ...size };
  } catch {
    return null;
  }
}

export interface ChosenPhoto { photo: Fetched; clean: PhotoPick['clean'] }

/**
 * Fetch the candidates and let Haiku choose one. Returns null when there's no usable photo,
 * Claude or photo storage is off, or anything fails. Never throws: a missing photo must not
 * stop an import. Nothing is saved yet, so a failed import leaves nothing behind.
 * `alwaysKeep` (social posts): keep the post's cover even if it has text or a play button on it,
 * because that's the picture Nick recognises the recipe by.
 */
export async function choosePhoto(env: Env, title: string, candidates: string[], alwaysKeep: boolean): Promise<ChosenPhoto | null> {
  if (!env.PHOTOS || !aiEnabled(env) || !candidates.length) return null;
  try {
    // Several links can point at the same picture in different sizes; keep the biggest of each size class first.
    const fetched = (await Promise.all(candidates.map(fetchImage))).filter((f): f is Fetched => !!f);
    console.log('photo candidates', candidates.length, 'fetched', fetched.length);
    if (!fetched.length) return null;
    const pick = await aiPickPhoto(env, title, fetched.map((f) => ({ mediaType: f.mediaType, data: toBase64(f.bytes), width: f.width, height: f.height })), alwaysKeep);
    return pick ? { photo: fetched[pick.index], clean: pick.clean } : null;
  } catch (e) {
    console.log('choose photo failed', String(e));
    return null;
  }
}

/** Keep our own copy of the chosen photo and return the app's link to it. */
export async function savePhoto(env: Env, householdId: string, chosen: ChosenPhoto | null): Promise<string | null> {
  if (!chosen || !env.PHOTOS) return null;
  const { photo, clean } = chosen;
  try {
    const key = `${householdId}/${id()}`;
    await env.PHOTOS.put(key, photo.bytes, { httpMetadata: { contentType: photo.mediaType } });
    // The part of the photo with no text or icons on it, so the recipe page can frame the food.
    return `/api/photos/${key}${clean ? `?clean=${clean.top}-${clean.bottom}` : ''}`;
  } catch (e) {
    console.log('save photo failed', String(e));
    return null;
  }
}
