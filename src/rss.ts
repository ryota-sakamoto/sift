import { decodeHtmlEntities, stripHtmlToText } from './text';

export interface ParsedFeedItem {
  title: string;
  url: string;
  canonicalUrl: string;
  publishedAt: string; // ISO date
  rawHtml: string;
  cleanText: string;
  categories: string[];
}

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

    // Normalize trailing slash except for root path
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
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 8; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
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

function parseIsoDate(rawDate: string): string {
  if (!rawDate) return new Date().toISOString();
  const parsed = Date.parse(rawDate.trim());
  if (Number.isNaN(parsed)) {
    return new Date().toISOString();
  }
  return new Date(parsed).toISOString();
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
  const items: ParsedFeedItem[] = [];

  if (isAtom) {
    const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
    let match: RegExpExecArray | null;
    while ((match = entryRegex.exec(xml)) !== null) {
      const block = match[1] ?? '';
      const rawTitle = extractTagContent(block, ['title']);
      const title = stripHtmlToText(rawTitle);
      const rawLink = extractAtomLink(block);
      const url = resolveUrl(rawLink, feedUrl);

      if (!title || !url || !/^https?:\/\//i.test(url)) continue;

      const rawDate = extractTagContent(block, ['published', 'updated', 'dc:date']);
      const rawContent = extractTagContent(block, ['content', 'summary']);
      // Atom content may be HTML-escaped inside <content type="html">
      const decodedHtml = /<[^>]+>/.test(rawContent) ? rawContent : decodeHtmlEntities(rawContent);
      const cleanText = stripHtmlToText(decodedHtml);

      items.push({
        title,
        url,
        canonicalUrl: canonicalizeUrl(url),
        publishedAt: parseIsoDate(rawDate),
        rawHtml: decodedHtml,
        cleanText,
        categories: extractCategories(block),
      });
    }
    return items;
  }

  // RSS 2.0 / RDF <item> elements
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1] ?? '';
    const rawTitle = extractTagContent(block, ['title']);
    const title = stripHtmlToText(rawTitle);
    const rawLink = decodeHtmlEntities(extractTagContent(block, ['link', 'guid']));
    const url = resolveUrl(rawLink, feedUrl);

    if (!title || !url || !/^https?:\/\//i.test(url)) continue;

    const rawDate = extractTagContent(block, ['pubDate', 'dc:date', 'published', 'updated']);
    const contentEncoded = extractTagContent(block, ['content:encoded']);
    const description = extractTagContent(block, ['description', 'summary']);
    const rawContent = contentEncoded.length >= description.length ? contentEncoded : description;
    const decodedHtml = /<[^>]+>/.test(rawContent) ? rawContent : decodeHtmlEntities(rawContent);
    const cleanText = stripHtmlToText(decodedHtml);

    items.push({
      title,
      url,
      canonicalUrl: canonicalizeUrl(url),
      publishedAt: parseIsoDate(rawDate),
      rawHtml: decodedHtml,
      cleanText,
      categories: extractCategories(block),
    });
  }

  return items;
}
