import type { FeedValidationResult } from '../shared/types';
import { resolveFeedTags, type FeedTagger, type FeedTaggingSampleItem } from './tagger';
import { decodeHtmlEntities, stripHtmlToText } from './text';

export interface ParsedFeedItem {
  title: string;
  url: string;
  canonicalUrl: string;
  publishedAt: string; // ISO 8601 date
  cleanText: string;
  categories: string[];
}

const SIFT_USER_AGENT = 'SiftArticleRandomizer/1.0 (+https://github.com/ryota-sakamoto/sift)';
const DEFAULT_ACCEPT_HEADER =
  'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8';

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'ref',
  'ref_src',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
]);

/**
 * Fetches a URL with an AbortController timeout and standard Sift request headers.
 */
export async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs = 8000,
  accept = DEFAULT_ACCEPT_HEADER,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': SIFT_USER_AGENT,
        Accept: accept,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Normalizes a URL for deduplication: strips hash, tracking params, trailing slashes, lowercases host.
 */
export function canonicalizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const url = new URL(trimmed);
    url.hash = '';
    url.hostname = url.hostname.toLowerCase();

    for (const key of Array.from(url.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();

    if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
      url.pathname = url.pathname.replace(/\/+$/, '');
    }

    return url.toString();
  } catch {
    return trimmed;
  }
}

/**
 * Hashes a canonical URL into a compact 16-char hex ID using Web Crypto SHA-256.
 */
export async function hashArticleId(canonicalUrl: string): Promise<string> {
  const data = new TextEncoder().encode(canonicalUrl);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest, 0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

function unwrapCdata(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

function extractTagContent(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
    const match = block.match(regex);
    if (match?.[1] !== undefined) {
      const unwrapped = unwrapCdata(match[1]).trim();
      if (unwrapped.length > 0) {
        return unwrapped;
      }
    }
  }
  return '';
}

function extractCategories(block: string): string[] {
  const categories = new Set<string>();

  // Atom-style <category term="..." label="..." />
  const attrRegex = /<category\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(block)) !== null) {
    const attrs = match[1] ?? '';
    const termMatch = attrs.match(/\b(?:term|label)\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const val = termMatch?.[1] ?? termMatch?.[2];
    if (val) {
      const cleaned = decodeHtmlEntities(val).trim();
      if (cleaned) categories.add(cleaned);
    }
  }

  // RSS-style <category>...</category>
  const elemRegex = /<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi;
  while ((match = elemRegex.exec(block)) !== null) {
    const raw = unwrapCdata(match[1] ?? '');
    const cleaned = stripHtmlToText(raw).trim();
    if (cleaned) categories.add(cleaned);
  }

  return [...categories];
}

function extractAtomLink(entryBlock: string): string {
  const linkRegex = /<link\b([^>]*?)\/?>/gi;
  let fallbackHref = '';
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(entryBlock)) !== null) {
    const attrs = match[1] ?? '';
    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const href = hrefMatch?.[1] ?? hrefMatch?.[2] ?? '';
    if (!href) continue;

    const relMatch = attrs.match(/\brel\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const rel = (relMatch?.[1] ?? relMatch?.[2] ?? 'alternate').toLowerCase();

    if (rel === 'alternate') {
      return decodeHtmlEntities(href.trim());
    }
    if (!fallbackHref && rel !== 'self' && rel !== 'replies') {
      fallbackHref = decodeHtmlEntities(href.trim());
    }
  }

  return fallbackHref || decodeHtmlEntities(extractTagContent(entryBlock, ['id']));
}

function extractRawBodyContent(block: string, isAtom: boolean): string {
  if (isAtom) {
    return extractTagContent(block, ['content', 'summary']);
  }
  const contentEncoded = extractTagContent(block, ['content:encoded']);
  const description = extractTagContent(block, ['description', 'summary']);
  return contentEncoded.length >= description.length ? contentEncoded : description;
}

function parseIsoDate(rawDate: string): string {
  if (!rawDate) return new Date().toISOString();
  const parsed = Date.parse(rawDate.trim());
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

function resolveUrl(candidate: string, baseUrl?: string): string {
  const cleaned = candidate.trim();
  if (!cleaned) return '';
  try {
    return baseUrl ? new URL(cleaned, baseUrl).toString() : new URL(cleaned).toString();
  } catch {
    return cleaned;
  }
}

/**
 * Parses RSS 2.0, RSS 1.0/RDF, and Atom XML feeds without Node-specific dependencies.
 */
export function parseFeedXml(xml: string, feedUrl?: string): ParsedFeedItem[] {
  if (!xml || typeof xml !== 'string') return [];

  const isAtom = /<feed[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const itemRegex = isAtom
    ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi
    : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  const items: ParsedFeedItem[] = [];

  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1] ?? '';
    const title = stripHtmlToText(extractTagContent(block, ['title']));
    const rawLink = isAtom
      ? extractAtomLink(block)
      : decodeHtmlEntities(extractTagContent(block, ['link', 'guid']));
    const url = resolveUrl(rawLink, feedUrl);

    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    const rawDate = extractTagContent(block, ['pubDate', 'published', 'updated', 'dc:date']);
    const rawContent = extractRawBodyContent(block, isAtom);
    const decodedHtml = /<[^>]+>/.test(rawContent) ? rawContent : decodeHtmlEntities(rawContent);

    items.push({
      title,
      url,
      canonicalUrl: canonicalizeUrl(url),
      publishedAt: parseIsoDate(rawDate),
      cleanText: stripHtmlToText(decodedHtml),
      categories: extractCategories(block),
    });
  }

  return items;
}

/**
 * Extracts the top-level feed <title> from RSS <channel> or Atom <feed> XML (excluding item/entry titles).
 */
export function extractFeedTitle(xml: string): string | undefined {
  if (!xml) return undefined;
  const beforeItems = xml.split(/<(?:item|entry)\b/i)[0] ?? xml;
  const raw = extractTagContent(beforeItems, ['title']);
  return stripHtmlToText(raw).trim() || undefined;
}

/**
 * Looks for an RSS/Atom `<link rel="alternate" type="application/rss+xml|atom+xml" href="...">` in HTML.
 */
export function discoverFeedUrlFromHtml(html: string, pageUrl: string): string | undefined {
  if (!html) return undefined;
  const linkRegex = /<link\b([^>]*?)\/?>/gi;
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html)) !== null) {
    const attrs = match[1] ?? '';
    const isAlternate = /\brel\s*=\s*(?:"[^"]*\balternate\b[^"]*"|'[^']*\balternate\b[^']*')/i.test(
      attrs,
    );
    const isFeedType =
      /\btype\s*=\s*(?:"application\/(?:rss|atom)\+xml"|'application\/(?:rss|atom)\+xml')/i.test(
        attrs,
      );
    if (!isAlternate || !isFeedType) continue;

    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const href = hrefMatch?.[1] ?? hrefMatch?.[2];
    if (href) {
      const resolved = resolveUrl(decodeHtmlEntities(href), pageUrl);
      if (/^https?:\/\//i.test(resolved)) {
        return resolved;
      }
    }
  }

  return undefined;
}

export function toFeedTaggingSamples(items: readonly ParsedFeedItem[]): FeedTaggingSampleItem[] {
  return items.map((item) => ({
    title: item.title,
    excerpt: item.cleanText,
    categories: item.categories,
  }));
}

/**
 * Fetches a feed URL with a bounded timeout, verifies it parses into valid RSS/Atom items,
 * and derives feed-level taxonomy tags via `feedTagger`.
 */
export async function validateFeedUrl(
  rawUrl: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = 8000,
  feedTagger?: FeedTagger,
): Promise<FeedValidationResult> {
  const url = rawUrl.trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return { valid: false, error: 'Feed URL must use http:// or https://.' };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      fetchFn,
      url,
      timeoutMs,
      'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, text/html;q=0.5, */*;q=0.3',
    );
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? `Timed out after ${Math.round(timeoutMs / 1000)}s fetching feed.`
        : `Could not fetch feed: ${err instanceof Error ? err.message : String(err)}`;
    return { valid: false, error: msg };
  }

  if (!response.ok) {
    return { valid: false, error: `Feed returned HTTP ${response.status}.` };
  }

  let body: string;
  try {
    body = await response.text();
  } catch (err) {
    return {
      valid: false,
      error: `Failed to read response body: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const items = parseFeedXml(body, url);
  if (items.length === 0) {
    const suggestedUrl = discoverFeedUrlFromHtml(body, url);
    return {
      valid: false,
      error: suggestedUrl
        ? `This URL is not an RSS/Atom feed, but a feed link was found at ${suggestedUrl}.`
        : 'URL did not contain any valid RSS 2.0 or Atom items.',
      ...(suggestedUrl ? { suggestedUrl } : {}),
    };
  }

  const feedTitle = extractFeedTitle(body);
  const inferredTags = await resolveFeedTags(
    {
      feedTitle,
      feedUrl: url,
      items: toFeedTaggingSamples(items),
    },
    feedTagger,
  );

  return {
    valid: true,
    feedTitle,
    itemCount: items.length,
    sampleTitle: items[0]?.title,
    ...(inferredTags.length > 0 ? { inferredTags } : {}),
  };
}
