import { describe, expect, it } from 'vitest';
import { instagramEmbedImages, photoCandidates, youtubeId } from '../shared/photoCandidates';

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
