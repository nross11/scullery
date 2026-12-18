import { describe, expect, it } from 'vitest';
import { imageSize, instagramEmbedImages, photoCandidates, youtubeId } from '../shared/photoCandidates';

describe('photoCandidates', () => {
  it('puts the recipe photo first, then the share images, without duplicates', () => {
    const html = `<meta property="og:image" content="https://site.test/og.jpg"><meta name="twitter:image" content="/tw.jpg">`;
    expect(photoCandidates({ html, url: 'https://site.test/r/1', kind: 'web', schemaImage: 'https://site.test/og.jpg' }))
      .toEqual(['https://site.test/og.jpg', 'https://site.test/tw.jpg']);
  });
  it('uses YouTube thumbnails for videos and shorts', () => {
    expect(youtubeId('https://www.youtube.com/shorts/abcDEF12345')).toBe('abcDEF12345');
    expect(youtubeId('https://youtu.be/abcDEF12345?si=x')).toBe('abcDEF12345');
    expect(photoCandidates({ html: '', url: 'https://www.youtube.com/watch?v=abcDEF12345', kind: 'youtube' })[0]).toBe('https://i.ytimg.com/vi/abcDEF12345/maxresdefault.jpg');
  });
  it('keeps at most four and drops non-http links', () => {
    const extra = ['data:image/png;base64,xx', ...Array.from({ length: 6 }, (_, i) => `https://cdn.test/${i}.jpg`)];
    const out = photoCandidates({ html: '', url: 'https://www.tiktok.com/@a/video/1', kind: 'tiktok', extra });
    expect(out).toHaveLength(4);
    expect(out[0]).toBe('https://cdn.test/0.jpg');
  });
  it('reads the cover image from an Instagram embed page', () => {
    const html = `<img class="EmbeddedMediaImage" alt="x" src="https://scontent.cdninstagram.com/v/a.jpg?x=1&amp;y=2">`;
    expect(instagramEmbedImages(html)).toEqual(['https://scontent.cdninstagram.com/v/a.jpg?x=1&y=2']);
  });
});

describe('imageSize', () => {
  it('reads a PNG header', () => {
    const b = new Uint8Array(32);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x04, 0x38, 0, 0, 0x02, 0x80]);
    expect(imageSize(b)).toEqual({ width: 1080, height: 640 });
  });
  it('reads a progressive JPEG frame header after an APP segment', () => {
    // SOI, APP0 (length 16), SOF2: height 640, width 360 (like an Instagram embed frame)
    const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...new Array(14).fill(0), 0xff, 0xc2, 0, 17, 8, 0x02, 0x80, 0x01, 0x68, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(imageSize(b)).toEqual({ width: 360, height: 640 });
  });
});

import { pickFromVerdicts, type PhotoVerdict } from '../shared/photoCandidates';
const v = (o: Partial<PhotoVerdict>): PhotoVerdict => ({ number: 1, play_button: false, text_overlay: false, shows_dish: true, person_main: false, collage: false, poor_quality: false, appeal: 7, clean_top: 0, clean_bottom: 100, ...o });
describe('pickFromVerdicts', () => {
  const sizes = [{ width: 720, height: 1280 }, { width: 360, height: 640 }];
  it('keeps an Instagram cover with a banner and records its clean band', () => {
    expect(pickFromVerdicts([v({ text_overlay: true, play_button: true, clean_top: 0, clean_bottom: 60 })], sizes, true))
      .toEqual({ index: 0, clean: { top: 0, bottom: 56 } });
  });
  it('reads a clean band given as fractions', () => {
    expect(pickFromVerdicts([v({ text_overlay: true, clean_top: 0, clean_bottom: 0.6 })], sizes, true)?.clean).toEqual({ top: 0, bottom: 56 });
  });
  it('prefers a clean photo, then the bigger one', () => {
    expect(pickFromVerdicts([v({ number: 1, text_overlay: true }), v({ number: 2 })], sizes, true)?.index).toBe(1);
    expect(pickFromVerdicts([v({ number: 1 }), v({ number: 2 })], sizes, true)?.index).toBe(0);
  });
  it('drops a website photo that is not the dish, but keeps a social cover anyway', () => {
    expect(pickFromVerdicts([v({ shows_dish: false })], sizes, false)).toBeNull();
    expect(pickFromVerdicts([v({ person_main: true })], sizes, true)?.index).toBe(0);
  });
});

describe('instagramEmbedImages srcset', () => {
  it('takes the widest srcset entry first', () => {
    const html = `<img class="EmbeddedMediaImage" src="https://cdn.test/s.jpg" srcset="https://cdn.test/a.jpg?x=1&amp;y=2 720w,https://cdn.test/b.jpg 320w">`;
    expect(instagramEmbedImages(html)).toEqual(['https://cdn.test/a.jpg?x=1&y=2', 'https://cdn.test/s.jpg']);
  });
});

import { instagramCover } from '../shared/photoCandidates';
describe('instagramCover', () => {
  it('accepts Instagram image hosts only, and decodes &amp;', () => {
    expect(instagramCover('https://scontent-akl1-1.cdninstagram.com/v/a.jpg?x=1&amp;y=2')).toBe('https://scontent-akl1-1.cdninstagram.com/v/a.jpg?x=1&y=2');
    expect(instagramCover('https://evil.test/a.jpg')).toBeNull();
    expect(instagramCover('https://cdninstagram.com.evil.test/a.jpg')).toBeNull();
    expect(instagramCover('http://scontent.cdninstagram.com/a.jpg')).toBeNull();
  });
});
