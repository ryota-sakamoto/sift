import { describe, expect, it } from 'vitest';
import {
  canonicalizeUrl,
  discoverFeedUrlFromHtml,
  extractFeedTitle,
  hashArticleId,
  parseFeedXml,
} from './rss';

describe('RSS & Atom parsing', () => {
  it('parses RSS 2.0 items with CDATA and content:encoded', () => {
    const rss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
        <channel>
          <title>Systems Blog</title>
          <item>
            <title><![CDATA[How TCP Congestion Control Works]]></title>
            <link>https://example.com/posts/tcp/?utm_source=rss&amp;ref=hn#top</link>
            <pubDate>Tue, 14 Jan 2025 10:00:00 GMT</pubDate>
            <description>Short teaser</description>
            <category>Networking</category>
            <content:encoded><![CDATA[<p>Deep dive into BBR and CUBIC congestion windows.</p>]]></content:encoded>
          </item>
        </channel>
      </rss>`;

    const items = parseFeedXml(rss, 'https://example.com/rss.xml');
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toBe('How TCP Congestion Control Works');
    expect(items[0]!.canonicalUrl).toBe('https://example.com/posts/tcp');
    expect(items[0]!.cleanText).toContain('BBR and CUBIC');
    expect(items[0]!.publishedAt).toBe('2025-01-14T10:00:00.000Z');
    expect(items[0]!.categories).toEqual(['Networking']);
  });

  it('parses Atom feeds with alternate link and escaped HTML content', () => {
    const atom = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <title>Kernel Notes</title>
        <entry>
          <title>Inside eBPF Verifier</title>
          <link rel="self" href="https://blog.example.org/self"/>
          <link rel="alternate" href="/ebpf-verifier/"/>
          <published>2022-06-10T08:30:00Z</published>
          <content type="html">&lt;p&gt;Symbolic execution in the Linux kernel.&lt;/p&gt;</content>
        </entry>
      </feed>`;

    const items = parseFeedXml(atom, 'https://blog.example.org/atom.xml');
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toBe('Inside eBPF Verifier');
    expect(items[0]!.canonicalUrl).toBe('https://blog.example.org/ebpf-verifier');
    expect(items[0]!.cleanText).toBe('Symbolic execution in the Linux kernel.');
  });

  it('canonicalizes tracking query params and produces stable SHA-256 IDs', async () => {
    const a = canonicalizeUrl('https://Blog.Example.com/post/?b=2&utm_campaign=x&a=1#sec');
    const b = canonicalizeUrl('https://blog.example.com/post?a=1&b=2');
    expect(a).toBe(b);
    expect(await hashArticleId(a)).toBe(await hashArticleId(b));
    expect((await hashArticleId(a)).length).toBe(16);
  });

  it('extracts feed title without picking item title and discovers alternate feed links in HTML', () => {
    const rss = `<rss><channel><title>Systems Blog</title><item><title>First Post</title></item></channel></rss>`;
    expect(extractFeedTitle(rss)).toBe('Systems Blog');

    const html = `<html><head><link rel="alternate" type="application/atom+xml" href="/feed.xml" /></head></html>`;
    expect(discoverFeedUrlFromHtml(html, 'https://example.org/blog')).toBe(
      'https://example.org/feed.xml',
    );
  });
});
