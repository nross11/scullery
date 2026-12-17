// Where an import's photo can come from. Pure functions, so they can be tested without the network.

import { metaContent } from './importer';
import type { SourceKind } from './recipe';

const MAX_CANDIDATES = 4;

function decodeUrl(u: string): string {
  return u.replace(/&amp;/g, '&').replace(/\\u0026/g, '&').replace(/&#x2F;/gi, '/').trim();
}

function absolute(u: string | null | undefined, base: string): string | null {
  if (!u) return null;
  try {
    const out = new URL(decodeUrl(u), base);
    return out.protocol === 'https:' || out.protocol === 'http:' ? out.toString() : null;
  } catch {
    return null;
  }
}

export function youtubeId(url: string): string | null {
  return url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/)?.[1] ?? null;
}

/** The big image in an Instagram embed page: the post's cover photo or video frame. */
export function instagramEmbedImages(embedHtml: string): string[] {
  const out: string[] = [];
  for (const m of embedHtml.matchAll(/<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]*>/gi)) {
    const src = m[0].match(/\ssrc=["']([^"']+)["']/i)?.[1];
    if (src) out.push(decodeUrl(src));
  }
  return out;
}

/**
 * Candidate photo links for an import, best guess first, without duplicates.
 * `extra` holds links found elsewhere, such as Instagram's embed page or TikTok's oEmbed thumbnail.
 */
export function photoCandidates(input: { html: string; url: string; kind: SourceKind; schemaImage?: string | null; extra?: (string | null | undefined)[] }): string[] {
  const { html, url, kind } = input;
  const raw: (string | null | undefined)[] = [];
  if (kind === 'youtube') {
    const id = youtubeId(url);
    if (id) raw.push(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  }
  raw.push(input.schemaImage, ...(input.extra ?? []));
  if (html) raw.push(metaContent(html, 'og:image'), metaContent(html, 'og:image:secure_url'), metaContent(html, 'twitter:image'));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const abs = absolute(r, url);
    if (!abs || seen.has(abs)) continue;
    seen.add(abs);
    out.push(abs);
    if (out.length >= MAX_CANDIDATES) break;
  }
  return out;
}

/** Width and height from a JPEG, PNG or WebP header, without decoding the image. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const u16 = (i: number) => (b[i] << 8) | b[i + 1];
  const le16 = (i: number) => b[i] | (b[i + 1] << 8);
  if (b[0] === 0x89 && b[1] === 0x50) return { width: (u16(16) << 16) | u16(18), height: (u16(20) << 16) | u16(22) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xff) { i += marker === 0xff ? 1 : 2; continue; }
      // Start-of-frame markers carry the size (C0-CF, except C4 DHT, C8 JPG and CC DAC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { height: u16(i + 5), width: u16(i + 7) };
      i += 2 + u16(i + 2);
    }
    return null;
  }
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === 'VP8X') return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    if (chunk === 'VP8 ') return { width: le16(26) & 0x3fff, height: le16(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}
