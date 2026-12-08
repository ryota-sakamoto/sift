import { CURRENT_CLASSIFIER_VERSION } from '../shared/taxonomy';
import type { Article, BackfillSummary, IngestSummary } from '../shared/types';
import { createClassifier, type ArticleClassifier } from './classifier';
import { SiftKvStore } from './kv';
import { hashArticleId, parseFeedXml } from './rss';
import { buildRawExcerpt, estimateReadingTimeMin, extractMainTextFromHtml } from './text';
import { DEFAULT_INGEST_MAX_NEW_PER_RUN, type Env } from './types';

export interface IngestDependencies {
  fetchFn?: typeof fetch;
  classifier?: ArticleClassifier;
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
        'User-Agent': 'SiftArticleRandomizer/1.0 (+https://github.com/sift)',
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
 * extracts clean text excerpts and reading times, classifies new or outdated articles
 * via LLM, and updates KV articles and pools.
 */
export async function runIngestion(
  env: Env,
  deps: IngestDependencies = {},
): Promise<IngestSummary> {
  const fetchFn = deps.fetchFn ?? fetch;
  const classifier = deps.classifier ?? createClassifier(env, fetchFn);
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
    reclassified: 0,
    errors: [],
  };

  let processedClassifications = 0;

  for (const source of sources) {
    if (processedClassifications >= maxNewPerRun) break;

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
      if (processedClassifications >= maxNewPerRun) break;

      const id = await hashArticleId(item.canonicalUrl);
      const existing = await store.getArticle(id);

      if (existing) {
        if (existing.classifierVersion < CURRENT_CLASSIFIER_VERSION) {
          try {
            const classification = await classifier.classify({
              title: existing.title,
              sourceName: existing.sourceName,
              url: existing.url,
              rawExcerpt: existing.rawExcerpt,
            });
            const updated: Article = {
              ...existing,
              summaryOneLiner: classification.summaryOneLiner,
              articleType: classification.articleType,
              evergreenScore: classification.evergreenScore,
              tags: classification.tags,
              classifierVersion: CURRENT_CLASSIFIER_VERSION,
            };
            await store.putArticle(updated);
            await store.syncArticlePools(updated, existing.tags);
            summary.reclassified++;
            processedClassifications++;
          } catch (err) {
            summary.errors.push(
              `Reclassify ${existing.id}: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        } else {
          summary.skippedExisting++;
        }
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

      try {
        const classification = await classifier.classify({
          title: item.title,
          sourceName: source.name,
          url: item.canonicalUrl,
          rawExcerpt,
        });

        const article: Article = {
          id,
          sourceName: source.name,
          title: item.title,
          url: item.canonicalUrl,
          publishedAt: item.publishedAt,
          rawExcerpt,
          readingTimeMin,
          summaryOneLiner: classification.summaryOneLiner,
          articleType: classification.articleType,
          evergreenScore: classification.evergreenScore,
          tags: classification.tags,
          classifierVersion: CURRENT_CLASSIFIER_VERSION,
          status: 'unread',
        };

        await store.putArticle(article);
        await store.syncArticlePools(article);
        summary.newArticlesAdded++;
        processedClassifications++;
      } catch (err) {
        summary.errors.push(
          `Classify "${item.title}": ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  return summary;
}

export interface BackfillOptions {
  force?: boolean;
  limit?: number;
  classifier?: ArticleClassifier;
  fetchFn?: typeof fetch;
}

/**
 * Re-classifies stored articles whose `classifierVersion` is outdated (or all articles when `force: true`)
 * using their saved `rawExcerpt`, then rebuilds all KV pools cleanly.
 */
export async function runBackfill(
  env: Env,
  options: BackfillOptions = {},
): Promise<BackfillSummary> {
  const fetchFn = options.fetchFn ?? fetch;
  const classifier = options.classifier ?? createClassifier(env, fetchFn);
  const store = new SiftKvStore(env.SIFT_KV);
  const force = options.force ?? false;
  const limit = options.limit && options.limit > 0 ? options.limit : 50;

  const ids = await store.listAllArticleIds();
  const summary: BackfillSummary = {
    scanned: 0,
    reclassified: 0,
    poolsRebuilt: false,
    errors: [],
  };

  const allArticles: Article[] = [];

  for (const id of ids) {
    const article = await store.getArticle(id);
    if (!article) continue;
    summary.scanned++;

    const needsReclassification = force || article.classifierVersion < CURRENT_CLASSIFIER_VERSION;
    if (needsReclassification && summary.reclassified < limit) {
      try {
        const classification = await classifier.classify({
          title: article.title,
          sourceName: article.sourceName,
          url: article.url,
          rawExcerpt: article.rawExcerpt,
        });

        const updated: Article = {
          ...article,
          summaryOneLiner: classification.summaryOneLiner,
          articleType: classification.articleType,
          evergreenScore: classification.evergreenScore,
          tags: classification.tags,
          classifierVersion: CURRENT_CLASSIFIER_VERSION,
        };
        await store.putArticle(updated);
        allArticles.push(updated);
        summary.reclassified++;
        continue;
      } catch (err) {
        summary.errors.push(
          `Backfill ${article.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    allArticles.push(article);
  }

  await store.rebuildAllPools(allArticles);
  summary.poolsRebuilt = true;

  return summary;
}
