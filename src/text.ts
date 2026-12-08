const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
};

export const MAX_EXCERPT_CHARS = 2000;
const WORDS_PER_MINUTE = 220;

/**
 * Decodes common named, decimal, and hexadecimal HTML/XML entities.
 */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/**
 * Strips scripts, styles, HTML tags, and normalizes whitespace into clean plain text.
 */
export function stripHtmlToText(html: string): string {
  if (!html) return '';

  let text = html
    // Remove script, style, noscript, svg, template blocks
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    // Remove HTML comments
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Replace block-level boundaries with spaces so words don't glue together
    .replace(/<\/?(p|div|br|li|tr|td|th|h[1-6]|section|article|blockquote|pre|hr)\b[^>]*>/gi, ' ')
    // Strip remaining tags
    .replace(/<[^>]+>/g, ' ');

  text = decodeHtmlEntities(text);

  // Normalize whitespace
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Extracts the main textual content from an HTML document, preferring <article> or <main> if present.
 */
export function extractMainTextFromHtml(html: string): string {
  if (!html) return '';
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch?.[1]) {
    const extracted = stripHtmlToText(articleMatch[1]);
    if (extracted.length >= 250) {
      return extracted;
    }
  }
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch?.[1]) {
    const extracted = stripHtmlToText(mainMatch[1]);
    if (extracted.length >= 250) {
      return extracted;
    }
  }
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return stripHtmlToText(bodyMatch?.[1] ?? html);
}

/**
 * Trims clean text to ~2,000 characters on a word boundary for KV storage and future backfills.
 */
export function buildRawExcerpt(cleanText: string, maxChars = MAX_EXCERPT_CHARS): string {
  const normalized = cleanText.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;

  const sliced = normalized.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > maxChars * 0.75) {
    return `${sliced.slice(0, lastSpace).trim()}…`;
  }
  return `${sliced.trim()}…`;
}

/**
 * Extracts a concise 1-2 sentence snippet (up to ~220 chars) from clean text for card display.
 */
export function extractSummarySnippet(
  cleanText: string,
  fallbackTitle: string,
  maxChars = 220,
): string {
  const normalized = cleanText.replace(/\s+/g, ' ').trim();
  if (!normalized) return fallbackTitle;
  if (normalized.length <= maxChars) return normalized;

  // Prefer ending cleanly on a sentence boundary within [80, maxChars]
  const windowText = normalized.slice(0, maxChars);
  const sentenceMatches = [...windowText.matchAll(/[.!?](?:\s|$)/g)];
  const lastSentenceEnd = sentenceMatches.at(-1)?.index;
  if (lastSentenceEnd !== undefined && lastSentenceEnd >= 70) {
    return windowText.slice(0, lastSentenceEnd + 1).trim();
  }

  return buildRawExcerpt(normalized, maxChars);
}

/**
 * Estimates reading time in whole minutes (minimum 1 minute) from word/character count.
 */
export function estimateReadingTimeMin(cleanText: string): number {
  const trimmed = cleanText.trim();
  if (!trimmed) return 1;

  const words = trimmed.split(/\s+/).filter(Boolean).length;
  // For CJK or unspaced text (average token length > 15 chars), fall back to character-based estimate
  const avgTokenLen = trimmed.length / Math.max(1, words);
  const effectiveWords = avgTokenLen > 15 ? Math.ceil(trimmed.length / 4.5) : words;

  return Math.max(1, Math.round(effectiveWords / WORDS_PER_MINUTE));
}
