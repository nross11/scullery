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

/**
 * A cover link sent by the phone (see the Save to Scullery Shortcut). Only Instagram's own image
 * hosts are accepted, so the server never fetches an arbitrary address it was handed.
 */
export function instagramCover(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(decodeUrl(raw));
    return u.protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** The big image in an Instagram embed page: the post's cover photo or video frame. */
export function instagramEmbedImages(embedHtml: string): string[] {
  const out: string[] = [];
  for (const m of embedHtml.matchAll(/<img[^>]+class=["'][^"']*EmbeddedMediaImage[^"']*["'][^>]*>/gi)) {
    // Prefer the widest size in srcset (Instagram offers up to 720 or 1080 px; og:image is only 640 px tall).
    const srcset = m[0].match(/\ssrcset=["']([^"']+)["']/i)?.[1];
    if (srcset) {
      const sizes = decodeUrl(srcset).split(/,\s*(?=https?:)/).map((part) => {
        const [u, w] = part.trim().split(/\s+/);
        return { u, w: parseInt(w, 10) || 0 };
      }).filter((x) => x.u).sort((a, b) => b.w - a.w);
      if (sizes[0]) out.push(sizes[0].u);
    }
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

export interface PhotoVerdict {
  number: number; play_button: boolean; text_overlay: boolean; shows_dish: boolean; person_main: boolean;
  collage: boolean; poor_quality: boolean; appeal: number; clean_top: number; clean_bottom: number;
}

export interface PhotoPick { index: number; clean: { top: number; bottom: number } | null }

/**
 * Choose the cover from Haiku's checks. Photos with no text or play button win; among the rest,
 * appeal and size decide. Overlays are allowed (the recipe page frames the clean part), but a
 * photo must show the dish and not be a collage or mostly a person. With `alwaysKeep`, the
 * best-ranked photo is kept even if it fails those checks.
 */
export function pickFromVerdicts(verdicts: PhotoVerdict[], sizes: { width: number; height: number }[], alwaysKeep: boolean): PhotoPick | null {
  const valid = verdicts.filter((v) => Number.isInteger(v.number) && v.number >= 1 && v.number <= sizes.length);
  const usable = (v: PhotoVerdict) => v.shows_dish && !v.collage && !v.person_main;
  const score = (v: PhotoVerdict) => {
    const s = sizes[v.number - 1];
    return (usable(v) ? 100 : 0) + (v.play_button || v.text_overlay ? 0 : 20) + (v.poor_quality ? 0 : 10) + v.appeal + Math.min(s.width, 1080) / 216;
  };
  const ranked = [...valid].sort((a, b) => score(b) - score(a));
  const best = ranked.find((v) => alwaysKeep || usable(v));
  if (!best) return null;
  let clean: PhotoPick['clean'] = null;
  // Keep a small margin from the text, since Haiku's edges are estimates.
  // Haiku is asked for percentages; accept fractions (0-1) too rather than lose the framing.
  const fractions = best.clean_bottom > 0 && best.clean_bottom <= 1;
  const rawTop = Math.round(best.clean_top * (fractions ? 100 : 1));
  const rawBottom = Math.round(best.clean_bottom * (fractions ? 100 : 1));
  const top = Math.max(0, Math.min(100, rawTop > 0 ? rawTop + 4 : 0));
  const bottom = Math.max(0, Math.min(100, rawBottom < 100 ? rawBottom - 4 : 100));
  if ((best.play_button || best.text_overlay) && bottom - top >= 15) clean = { top, bottom };
  return { index: best.number - 1, clean };
}
