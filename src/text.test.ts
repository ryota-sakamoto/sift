import { describe, expect, it } from 'vitest';
import {
  buildRawExcerpt,
  decodeHtmlEntities,
  estimateReadingTimeMin,
  extractMainTextFromHtml,
  stripHtmlToText,
} from './text';

describe('text utilities', () => {
  it('decodes named, decimal, and hex HTML entities', () => {
    expect(decodeHtmlEntities('A &amp; B &#8212; &#x201C;quoted&#x201D;')).toBe('A & B — “quoted”');
  });

  it('strips scripts, styles, and tags cleanly', () => {
    const html = `
      <style>body { color: red; }</style>
      <script>alert("x")</script>
      <h1>Linux io_uring</h1>
      <p>Fast&nbsp;async I/O in the kernel.</p>
    `;
    expect(stripHtmlToText(html)).toBe('Linux io_uring Fast async I/O in the kernel.');
  });

  it('prefers <article> block when extracting main HTML text', () => {
    const longBody = 'distributed consensus algorithms rely on quorums '.repeat(12);
    const html = `<html><body><nav>Menu links</nav><article><p>${longBody}</p></article><footer>Footer</footer></body></html>`;
    const extracted = extractMainTextFromHtml(html);
    expect(extracted).toContain('distributed consensus');
    expect(extracted).not.toContain('Menu links');
    expect(extracted).not.toContain('Footer');
  });

  it('builds a clean ~2000 char excerpt on a word boundary', () => {
    const text = 'kernel '.repeat(400);
    const excerpt = buildRawExcerpt(text, 200);
    expect(excerpt.length).toBeLessThanOrEqual(201);
    expect(excerpt.endsWith('…')).toBe(true);
  });

  it('estimates reading time with minimum 1 minute', () => {
    expect(estimateReadingTimeMin('short note')).toBe(1);
    const tenMinArticle = 'networking '.repeat(2200);
    expect(estimateReadingTimeMin(tenMinArticle)).toBeGreaterThanOrEqual(9);
    expect(estimateReadingTimeMin(tenMinArticle)).toBeLessThanOrEqual(12);
  });
});
