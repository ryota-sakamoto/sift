import type { Article, BackfillSummary, IngestSummary } from '../shared/types';
import { SiftKvStore } from './kv';
import { hashArticleId, parseFeedXml } from './rss';
import { deriveTags } from './tagger';
import {
  buildRawExcerpt,
  estimateReadingTimeMin,
  extractMainTextFromHtml,
  extractSummarySnippet,
} from './text';
import { DEFAULT_INGEST_MAX_NEW_PER_RUN, type Env } from './types';

export interface IngestDependencies {
  fetchFn?: typeof fetch;
  maxNewPerRun?: number;
  fetchFullPageWhenShort?: boolean;
}

const MIN_FEED_TEXT_CHARS_FOR_SKIP_PAGE_FETCH = 450;

async function fetchWithTimeout(
  fetchFn: typeof fetch,
  url: string,
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'SiftArticleRandomizer/1.0 (+https://github.com/ryota-sakamoto/sift)',
        Accept:
          'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches all configured RSS/Atom feeds, deduplicates by canonical URL hash,
 * extracts clean text excerpts, reading times, snippets, and deterministic tags,
 * then updates KV articles and pools.
 */
export async function runIngestion(
  env: Env,
  deps: IngestDependencies = {},
): Promise<IngestSummary> {
  const fetchFn = deps.fetchFn ?? fetch;
  const store = new SiftKvStore(env.SIFT_KV);
  const parsedLimit = Number.parseInt(env.INGEST_MAX_NEW_PER_RUN ?? '', 10);
  const maxNewPerRun =
    deps.maxNewPerRun ??
    (Number.isFinite(parsedLimit) && parsedLimit > 0
      ? parsedLimit
      : DEFAULT_INGEST_MAX_NEW_PER_RUN);
  const fetchFullPageWhenShort = deps.fetchFullPageWhenShort ?? true;

  const sources = await store.getSources();
  const summary: IngestSummary = {
    sourcesProcessed: 0,
    itemsDiscovered: 0,
    newArticlesAdded: 0,
    skippedExisting: 0,
    errors: [],
  };

  for (const source of sources) {
    if (summary.newArticlesAdded >= maxNewPerRun) break;

    let xml = '';
    try {
      const response = await fetchWithTimeout(fetchFn, source.url, 10000);
      if (!response.ok) {
        summary.errors.push(`${source.name}: HTTP ${response.status} fetching feed`);
        continue;
      }
      xml = await response.text();
      summary.sourcesProcessed++;
    } catch (err) {
      summary.errors.push(`${source.name}: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }

    const items = parseFeedXml(xml, source.url);
    summary.itemsDiscovered += items.length;

    for (const item of items) {
      if (summary.newArticlesAdded >= maxNewPerRun) break;

      const id = await hashArticleId(item.canonicalUrl);
      const existing = await store.getArticle(id);
      if (existing) {
        summary.skippedExisting++;
        continue;
      }

      // Extract clean text from feed item; if the feed only gave a short teaser, try fetching the full HTML
      let fullText = item.cleanText;
      if (fetchFullPageWhenShort && fullText.length < MIN_FEED_TEXT_CHARS_FOR_SKIP_PAGE_FETCH) {
        try {
          const pageRes = await fetchWithTimeout(fetchFn, item.url, 6000);
          if (pageRes.ok) {
            const contentType = pageRes.headers.get('content-type') ?? '';
            if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
              const html = await pageRes.text();
              const extracted = extractMainTextFromHtml(html);
              if (extracted.length > fullText.length) {
                fullText = extracted;
              }
            }
          }
        } catch {
          // Non-fatal: continue with whatever excerpt the RSS feed provided
        }
      }

      const rawExcerpt = buildRawExcerpt(fullText || item.title);
      const readingTimeMin = estimateReadingTimeMin(fullText || item.title);
      const summaryOneLiner = extractSummarySnippet(fullText, item.title);
      const tags = deriveTags({
        title: item.title,
        rawExcerpt,
        categories: item.categories,
        sourceTags: source.tags,
      });

      const article: Article = {
        id,
        sourceName: source.name,
        title: item.title,
        url: item.canonicalUrl,
        publishedAt: item.publishedAt,
        rawExcerpt,
        readingTimeMin,
        summaryOneLiner,
        tags,
        status: 'unread',
      };

      await store.putArticle(article);
      await store.syncArticlePools(article);
      summary.newArticlesAdded++;
    }
  }

  return summary;
}

/**
 * Re-derives tags and summary snippets for all stored articles using their saved `rawExcerpt`
 * and current source tags, then rebuilds all KV pools cleanly.
 */
export async function runBackfill(env: Env): Promise<BackfillSummary> {
  const store = new SiftKvStore(env.SIFT_KV);
  const sources = await store.getSources();
  const sourceTagsByName = new Map(sources.map((s) => [s.name, s.tags]));

  const ids = await store.listAllArticleIds();
  const summary: BackfillSummary = {
    scanned: 0,
    updated: 0,
    poolsRebuilt: false,
    errors: [],
  };

  const allArticles: Article[] = [];

  for (const id of ids) {
    const article = await store.getArticle(id);
    if (!article) continue;
    summary.scanned++;

    const nextTags = deriveTags({
      title: article.title,
      rawExcerpt: article.rawExcerpt,
      sourceTags: sourceTagsByName.get(article.sourceName),
    });
    const nextSummary = extractSummarySnippet(article.rawExcerpt, article.title);

    const tagsChanged =
      nextTags.length !== article.tags.length ||
      nextTags.some((tag, idx) => article.tags[idx] !== tag);
    const summaryChanged = nextSummary !== article.summaryOneLiner;

    if (tagsChanged || summaryChanged) {
      const updated: Article = {
        ...article,
        tags: nextTags,
        summaryOneLiner: nextSummary,
      };
      await store.putArticle(updated);
      allArticles.push(updated);
      summary.updated++;
    } else {
      allArticles.push(article);
    }
  }

  await store.rebuildAllPools(allArticles);
  summary.poolsRebuilt = true;

  return summary;
}
