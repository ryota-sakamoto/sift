import type { Article, BackfillSummary, FeedSource, IngestSummary } from '../shared/types';
import { SiftKvStore } from './kv';
import {
  extractFeedTitle,
  fetchWithTimeout,
  hashArticleId,
  parseFeedXml,
  toFeedTaggingSamples,
} from './rss';
import { deriveTags, resolveFeedTags, type FeedTagger, type FeedTaggingSampleItem } from './tagger';
import {
  buildRawExcerpt,
  estimateReadingTimeMin,
  extractMainTextFromHtml,
  extractSummarySnippet,
} from './text';
import { DEFAULT_INGEST_MAX_NEW_PER_RUN, type Env } from './types';

export interface IngestDependencies {
  fetchFn?: typeof fetch;
  feedTagger?: FeedTagger;
  maxNewPerRun?: number;
  fetchFullPageWhenShort?: boolean;
}

export interface BackfillDependencies {
  fetchFn?: typeof fetch;
  feedTagger?: FeedTagger;
}

const MIN_FEED_TEXT_CHARS_FOR_SKIP_PAGE_FETCH = 450;

/**
 * Fetches all configured RSS/Atom feeds, auto-tags any untagged feeds via `feedTagger`,
 * deduplicates articles by canonical URL hash, extracts clean excerpts/reading times/snippets/tags,
 * and updates KV articles and pools.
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
  const updatedSources: FeedSource[] = [...sources];
  let sourcesModified = false;

  const summary: IngestSummary = {
    sourcesProcessed: 0,
    itemsDiscovered: 0,
    newArticlesAdded: 0,
    skippedExisting: 0,
    errors: [],
  };
  const addedArticles: Article[] = [];

  try {
    for (let sourceIdx = 0; sourceIdx < updatedSources.length; sourceIdx++) {
      if (summary.newArticlesAdded >= maxNewPerRun) break;
      let source = updatedSources[sourceIdx]!;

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

      // Auto-derive tags for feeds that do not have tags assigned yet
      if ((!source.tags || source.tags.length === 0) && items.length > 0) {
        const inferredTags = await resolveFeedTags(
          {
            feedTitle: extractFeedTitle(xml) ?? source.name,
            feedUrl: source.url,
            items: toFeedTaggingSamples(items),
          },
          deps.feedTagger,
        );
        if (inferredTags.length > 0) {
          source = { ...source, tags: inferredTags };
          updatedSources[sourceIdx] = source;
          sourcesModified = true;
        }
      }

      for (const item of items) {
        if (summary.newArticlesAdded >= maxNewPerRun) break;

        const id = await hashArticleId(item.canonicalUrl);
        const existing = await store.getArticle(id);
        if (existing) {
          summary.skippedExisting++;
          continue;
        }

        // If the feed only included a short teaser, attempt to fetch the full HTML article
        let fullText = item.cleanText;
        if (fetchFullPageWhenShort && fullText.length < MIN_FEED_TEXT_CHARS_FOR_SKIP_PAGE_FETCH) {
          try {
            const pageRes = await fetchWithTimeout(fetchFn, item.url, 6000);
            if (pageRes.ok) {
              const contentType = pageRes.headers.get('content-type') ?? '';
              if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
                const extracted = extractMainTextFromHtml(await pageRes.text());
                if (extracted.length > fullText.length) {
                  fullText = extracted;
                }
              }
            }
          } catch {
            // Non-fatal: continue with whatever excerpt the RSS feed provided
          }
        }

        const textOrTitle = fullText || item.title;
        const rawExcerpt = buildRawExcerpt(textOrTitle);
        const article: Article = {
          id,
          sourceName: source.name,
          title: item.title,
          url: item.canonicalUrl,
          publishedAt: item.publishedAt,
          rawExcerpt,
          readingTimeMin: estimateReadingTimeMin(textOrTitle),
          summaryOneLiner: extractSummarySnippet(fullText, item.title),
          tags: deriveTags({
            title: item.title,
            rawExcerpt,
            categories: item.categories,
            sourceTags: source.tags,
          }),
          status: 'unread',
        };

        await store.putArticle(article);
        addedArticles.push(article);
        summary.newArticlesAdded++;
      }
    }
  } finally {
    if (sourcesModified) {
      await store.putSources(updatedSources);
    }
    if (addedArticles.length > 0) {
      await store.syncArticlePools(addedArticles);
    }
  }

  return summary;
}

/**
 * Auto-tags any untagged feeds via `feedTagger`, re-derives tags and summary snippets
 * for all stored articles using their saved `rawExcerpt` and feed tags, and rebuilds all KV pools.
 */
export async function runBackfill(
  env: Env,
  deps: BackfillDependencies = {},
): Promise<BackfillSummary> {
  const fetchFn = deps.fetchFn ?? fetch;
  const store = new SiftKvStore(env.SIFT_KV);
  const [sources, existingArticles] = await Promise.all([
    store.getSources(),
    store.listAllArticles(),
  ]);

  const articlesBySource = new Map<string, Article[]>();
  for (const article of existingArticles) {
    const list = articlesBySource.get(article.sourceName) ?? [];
    list.push(article);
    articlesBySource.set(article.sourceName, list);
  }

  const summary: BackfillSummary = {
    feedsTagged: 0,
    scanned: existingArticles.length,
    updated: 0,
    poolsRebuilt: false,
    errors: [],
  };

  const nextSources: FeedSource[] = [];
  for (const source of sources) {
    if (source.tags && source.tags.length > 0) {
      nextSources.push(source);
      continue;
    }

    const storedForSource = articlesBySource.get(source.name) ?? [];
    let samples: FeedTaggingSampleItem[] = storedForSource.slice(0, 15).map((art) => ({
      title: art.title,
      excerpt: art.rawExcerpt,
    }));
    let feedTitle = source.name;

    if (samples.length === 0) {
      try {
        const res = await fetchWithTimeout(fetchFn, source.url, 8000);
        if (res.ok) {
          const xml = await res.text();
          feedTitle = extractFeedTitle(xml) ?? source.name;
          samples = toFeedTaggingSamples(parseFeedXml(xml, source.url));
        }
      } catch {
        // Non-fatal: fall back to scoring feed name alone
      }
    }

    const inferredTags = await resolveFeedTags(
      {
        feedTitle,
        feedUrl: source.url,
        items: samples,
      },
      deps.feedTagger,
    );

    if (inferredTags.length > 0) {
      nextSources.push({ ...source, tags: inferredTags });
      summary.feedsTagged++;
    } else {
      nextSources.push(source);
    }
  }

  if (summary.feedsTagged > 0) {
    await store.putSources(nextSources);
  }

  const sourceTagsByName = new Map(nextSources.map((s) => [s.name, s.tags]));
  const allArticles: Article[] = [];

  for (const article of existingArticles) {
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
