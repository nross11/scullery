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
