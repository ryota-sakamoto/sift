import type { KVNamespace } from '@cloudflare/workers-types';
import { FIXED_TAXONOMY, type ArticleStatus, type TaxonomyTag } from '../shared/taxonomy';
import type { Article, EraFilter, FeedSource, LengthFilter } from '../shared/types';

export const KV_KEYS = {
  article: (id: string) => `article:${id}`,
  poolDefault: 'pool:default',
  poolTag: (tag: TaxonomyTag) => `pool:tag:${tag}`,
  sourcesConfig: 'sources:config',
} as const;

export function isArticleEligibleForPool(article: Article): boolean {
  return article.status === 'unread';
}

export function matchesLengthFilter(article: Article, length: LengthFilter): boolean {
  if (length === 'any') return true;
  if (length === 'quick') return article.readingTimeMin < 5;
  if (length === 'medium') return article.readingTimeMin >= 5 && article.readingTimeMin <= 15;
  if (length === 'deep') return article.readingTimeMin > 15;
  return true;
}

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const THREE_YEARS_MS = 3 * ONE_YEAR_MS;

export function matchesEraFilter(article: Article, era: EraFilter, nowMs = Date.now()): boolean {
  if (era === 'any') return true;
  const publishedMs = Date.parse(article.publishedAt);
  if (Number.isNaN(publishedMs)) return false;
  const ageMs = nowMs - publishedMs;
  if (era === 'recent') return ageMs <= ONE_YEAR_MS;
  if (era === 'classic') return ageMs >= THREE_YEARS_MS;
  return true;
}

function shuffleInPlace<T>(items: T[], rng: () => number = Math.random): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

export interface RandomDrawOptions {
  count: number;
  tag?: TaxonomyTag | null;
  length?: LengthFilter;
  era?: EraFilter;
  excludeIds?: Set<string>;
  nowMs?: number;
  rng?: () => number;
}

export interface RandomDrawResult {
  articles: Article[];
  exhausted: boolean;
}

export class SiftKvStore {
  constructor(private readonly kv: KVNamespace) {}

  async getArticle(id: string): Promise<Article | null> {
    return this.kv.get<Article>(KV_KEYS.article(id), 'json');
  }

  async putArticle(article: Article): Promise<void> {
    await this.kv.put(KV_KEYS.article(article.id), JSON.stringify(article));
  }

  async getPool(key: string): Promise<string[]> {
    const data = await this.kv.get<string[]>(key, 'json');
    return Array.isArray(data) ? data : [];
  }

  async putPool(key: string, ids: string[]): Promise<void> {
    const unique = [...new Set(ids)];
    await this.kv.put(key, JSON.stringify(unique));
  }

  async getSources(): Promise<FeedSource[]> {
    const stored = await this.kv.get<FeedSource[]>(KV_KEYS.sourcesConfig, 'json');
    return Array.isArray(stored) ? stored : [];
  }

  async putSources(sources: FeedSource[]): Promise<void> {
    await this.kv.put(KV_KEYS.sourcesConfig, JSON.stringify(sources));
  }

  /**
   * Lists every stored Article ID by paginating through `article:` KV keys.
   */
  async listAllArticleIds(): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | undefined;

    do {
      const page = await this.kv.list({ prefix: 'article:', cursor, limit: 1000 });
      for (const key of page.keys) {
        if (key.name.startsWith('article:')) {
          ids.push(key.name.slice('article:'.length));
        }
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);

    return ids;
  }

  /**
   * Loads all stored Article objects in parallel batches.
   */
  async listAllArticles(batchSize = 25): Promise<Article[]> {
    const ids = await this.listAllArticleIds();
    const articles: Article[] = [];

    for (let i = 0; i < ids.length; i += batchSize) {
      const fetched = await Promise.all(
        ids.slice(i, i + batchSize).map((id) => this.getArticle(id)),
      );
      for (const article of fetched) {
        if (article) articles.push(article);
      }
    }

    return articles;
  }

  /**
   * Computes total stored article count and per-source article counts for admin visibility.
   */
  async getArticleStatsBySource(): Promise<{
    totalArticles: number;
    articleCountBySource: Record<string, number>;
  }> {
    const articles = await this.listAllArticles();
    const articleCountBySource: Record<string, number> = {};

    for (const art of articles) {
      articleCountBySource[art.sourceName] = (articleCountBySource[art.sourceName] ?? 0) + 1;
    }

    return { totalArticles: articles.length, articleCountBySource };
  }

  private async syncPoolKey(
    key: string,
    addIds: ReadonlySet<string>,
    removeIds: ReadonlySet<string>,
  ): Promise<void> {
    if (addIds.size === 0 && removeIds.size === 0) return;

    const pool = await this.getPool(key);
    const next = pool.filter((id) => !removeIds.has(id));
    const existing = new Set(next);

    for (const id of addIds) {
      if (!existing.has(id)) {
        existing.add(id);
        next.push(id);
      }
    }

    if (next.length !== pool.length || next.some((id, idx) => pool[idx] !== id)) {
      await this.putPool(key, next);
    }
  }

  /**
   * Syncs one or more articles across `pool:default` and affected `pool:tag:{tag}` keys
   * using at most one KV read and one KV write per pool.
   */
  async syncArticlePools(
    input: Article | Article[],
    previousTags: TaxonomyTag[] = [],
  ): Promise<void> {
    const articles = Array.isArray(input) ? input : [input];
    if (articles.length === 0) return;

    const defaultAdd = new Set<string>();
    const defaultRemove = new Set<string>();
    const affectedTags = new Set<TaxonomyTag>(previousTags);

    for (const article of articles) {
      if (isArticleEligibleForPool(article)) {
        defaultAdd.add(article.id);
        defaultRemove.delete(article.id);
      } else {
        defaultRemove.add(article.id);
        defaultAdd.delete(article.id);
      }
      for (const tag of article.tags) {
        affectedTags.add(tag);
      }
    }

    const updates: Promise<void>[] = [
      this.syncPoolKey(KV_KEYS.poolDefault, defaultAdd, defaultRemove),
    ];

    for (const tag of affectedTags) {
      const tagAdd = new Set<string>();
      const tagRemove = new Set<string>();
      for (const article of articles) {
        if (isArticleEligibleForPool(article) && article.tags.includes(tag)) {
          tagAdd.add(article.id);
          tagRemove.delete(article.id);
        } else {
          tagRemove.add(article.id);
          tagAdd.delete(article.id);
        }
      }
      updates.push(this.syncPoolKey(KV_KEYS.poolTag(tag), tagAdd, tagRemove));
    }

    await Promise.all(updates);
  }

  /**
   * Rebuilds `pool:default` and every `pool:tag:{tag}` from scratch.
   * Useful after batch backfills to keep pools cleanly deduplicated and consistent.
   */
  async rebuildAllPools(articles?: Article[]): Promise<void> {
    const allArticles = articles ?? (await this.listAllArticles());

    const defaultPool: string[] = [];
    const tagPools = new Map<TaxonomyTag, string[]>();
    for (const tag of FIXED_TAXONOMY) {
      tagPools.set(tag, []);
    }

    for (const article of allArticles) {
      if (isArticleEligibleForPool(article)) {
        defaultPool.push(article.id);
        for (const tag of article.tags) {
          tagPools.get(tag)?.push(article.id);
        }
      }
    }

    await Promise.all([
      this.putPool(KV_KEYS.poolDefault, defaultPool),
      ...[...tagPools.entries()].map(([tag, ids]) => this.putPool(KV_KEYS.poolTag(tag), ids)),
    ]);
  }

  /**
   * Updates an article's status and keeps all affected KV pools in sync.
   */
  async updateArticleStatus(id: string, status: ArticleStatus): Promise<Article | null> {
    const article = await this.getArticle(id);
    if (!article) return null;

    if (article.status === status) {
      return article;
    }

    const updated: Article = { ...article, status };
    await this.putArticle(updated);
    await this.syncArticlePools(updated, article.tags);
    return updated;
  }

  /**
   * Randomly draws up to `count` eligible unread articles from the target pool, respecting
   * `excludeIds`, `length` & `era` filters, and preferring distinct `sourceName`s.
   */
  async drawRandomArticles(options: RandomDrawOptions): Promise<RandomDrawResult> {
    const count = Math.min(5, Math.max(1, Math.floor(options.count)));
    const tag = options.tag ?? null;
    const length = options.length ?? 'any';
    const era = options.era ?? 'any';
    const excludeIds = options.excludeIds ?? new Set<string>();
    const nowMs = options.nowMs ?? Date.now();
    const rng = options.rng ?? Math.random;

    const poolKey = tag ? KV_KEYS.poolTag(tag) : KV_KEYS.poolDefault;
    const rawPool = await this.getPool(poolKey);
    const candidates = rawPool.filter((id) => !excludeIds.has(id));
    shuffleInPlace(candidates, rng);

    const selected: Article[] = [];
    const seenSources = new Set<string>();
    const sameSourceFallback: Article[] = [];

    const batchSize = 16;
    let cursor = 0;

    while (cursor < candidates.length && selected.length < count) {
      const batchIds = candidates.slice(cursor, cursor + batchSize);
      cursor += batchSize;

      const loaded = await Promise.all(batchIds.map((id) => this.getArticle(id)));

      for (const article of loaded) {
        if (!article) continue;
        if (!isArticleEligibleForPool(article)) continue;
        if (tag && !article.tags.includes(tag)) continue;
        if (!matchesLengthFilter(article, length)) continue;
        if (!matchesEraFilter(article, era, nowMs)) continue;

        const sourceKey = article.sourceName.trim().toLowerCase();
        if (!seenSources.has(sourceKey)) {
          seenSources.add(sourceKey);
          selected.push(article);
          if (selected.length >= count) break;
        } else {
          sameSourceFallback.push(article);
        }
      }
    }

    // Backfill with same-source matches if we didn't find enough unique sources
    for (const fallback of sameSourceFallback) {
      if (selected.length >= count) break;
      selected.push(fallback);
    }

    return {
      articles: selected,
      exhausted: selected.length < count,
    };
  }
}
