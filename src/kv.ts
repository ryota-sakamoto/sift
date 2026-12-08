import { FIXED_TAXONOMY, type ArticleStatus, type TaxonomyTag } from '../shared/taxonomy';
import type { Article, EraFilter, FeedSource, LengthFilter } from '../shared/types';
import { DEFAULT_COOLDOWN_TTL_SECONDS } from './types';

export const KV_KEYS = {
  article: (id: string) => `article:${id}`,
  poolDefault: 'pool:default',
  poolTag: (tag: TaxonomyTag) => `pool:tag:${tag}`,
  poolBookmarked: 'pool:bookmarked',
  sourcesConfig: 'sources:config',
  cooldown: (id: string) => `cooldown:${id}`,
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
  cooldownTtlSeconds?: number;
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
   * Computes total stored article count and per-source article counts for admin visibility.
   */
  async getArticleStatsBySource(): Promise<{
    totalArticles: number;
    articleCountBySource: Record<string, number>;
  }> {
    const ids = await this.listAllArticleIds();
    const articleCountBySource: Record<string, number> = {};
    let totalArticles = 0;

    const batchSize = 25;
    for (let i = 0; i < ids.length; i += batchSize) {
      const chunk = ids.slice(i, i + batchSize);
      const fetched = await Promise.all(chunk.map((id) => this.getArticle(id)));
      for (const art of fetched) {
        if (!art) continue;
        totalArticles++;
        articleCountBySource[art.sourceName] = (articleCountBySource[art.sourceName] ?? 0) + 1;
      }
    }

    return { totalArticles, articleCountBySource };
  }

  async isOnCooldown(id: string): Promise<boolean> {
    const val = await this.kv.get(KV_KEYS.cooldown(id));
    return val !== null;
  }

  async setCooldown(id: string, ttlSeconds = DEFAULT_COOLDOWN_TTL_SECONDS): Promise<void> {
    // Cloudflare KV requires expirationTtl >= 60
    const safeTtl = Math.max(60, Math.round(ttlSeconds));
    await this.kv.put(KV_KEYS.cooldown(id), String(Date.now()), {
      expirationTtl: safeTtl,
    });
  }

  /**
   * Lists every stored Article object by paginating through `article:` KV keys.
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
   * Syncs a single article's presence across `pool:default`, `pool:tag:{tag}`, and `pool:bookmarked`.
   */
  async syncArticlePools(article: Article, previousTags: TaxonomyTag[] = []): Promise<void> {
    const eligible = isArticleEligibleForPool(article);
    const affectedTags = new Set<TaxonomyTag>([...previousTags, ...article.tags]);

    const poolUpdates: Promise<void>[] = [];

    // Update pool:default
    poolUpdates.push(
      (async () => {
        const pool = await this.getPool(KV_KEYS.poolDefault);
        const has = pool.includes(article.id);
        if (eligible && !has) {
          await this.putPool(KV_KEYS.poolDefault, [...pool, article.id]);
        } else if (!eligible && has) {
          await this.putPool(
            KV_KEYS.poolDefault,
            pool.filter((id) => id !== article.id),
          );
        }
      })(),
    );

    // Update pool:tag:{tag} for every relevant tag
    for (const tag of affectedTags) {
      const shouldBeInTagPool = eligible && article.tags.includes(tag);
      const key = KV_KEYS.poolTag(tag);
      poolUpdates.push(
        (async () => {
          const pool = await this.getPool(key);
          const has = pool.includes(article.id);
          if (shouldBeInTagPool && !has) {
            await this.putPool(key, [...pool, article.id]);
          } else if (!shouldBeInTagPool && has) {
            await this.putPool(
              key,
              pool.filter((id) => id !== article.id),
            );
          }
        })(),
      );
    }

    // Update pool:bookmarked
    poolUpdates.push(
      (async () => {
        const pool = await this.getPool(KV_KEYS.poolBookmarked);
        const has = pool.includes(article.id);
        if (article.status === 'bookmarked' && !has) {
          await this.putPool(KV_KEYS.poolBookmarked, [article.id, ...pool]);
        } else if (article.status !== 'bookmarked' && has) {
          await this.putPool(
            KV_KEYS.poolBookmarked,
            pool.filter((id) => id !== article.id),
          );
        }
      })(),
    );

    await Promise.all(poolUpdates);
  }

  /**
   * Rebuilds `pool:default`, every `pool:tag:{tag}`, and `pool:bookmarked` from scratch.
   * Useful after batch ingestion or backfill to keep pools cleanly deduplicated and consistent.
   */
  async rebuildAllPools(articles?: Article[]): Promise<void> {
    let allArticles = articles;
    if (!allArticles) {
      const ids = await this.listAllArticleIds();
      allArticles = [];
      const batchSize = 25;
      for (let i = 0; i < ids.length; i += batchSize) {
        const chunk = ids.slice(i, i + batchSize);
        const fetched = await Promise.all(chunk.map((id) => this.getArticle(id)));
        for (const art of fetched) {
          if (art) allArticles.push(art);
        }
      }
    }

    const defaultPool: string[] = [];
    const tagPools = new Map<TaxonomyTag, string[]>();
    for (const tag of FIXED_TAXONOMY) {
      tagPools.set(tag, []);
    }
    const bookmarkedPool: string[] = [];

    for (const article of allArticles) {
      if (article.status === 'bookmarked') {
        bookmarkedPool.push(article.id);
      }
      if (isArticleEligibleForPool(article)) {
        defaultPool.push(article.id);
        for (const tag of article.tags) {
          const list = tagPools.get(tag);
          if (list) list.push(article.id);
        }
      }
    }

    const writes: Promise<void>[] = [
      this.putPool(KV_KEYS.poolDefault, defaultPool),
      this.putPool(KV_KEYS.poolBookmarked, bookmarkedPool),
    ];

    for (const [tag, ids] of tagPools.entries()) {
      writes.push(this.putPool(KV_KEYS.poolTag(tag), ids));
    }

    await Promise.all(writes);
  }

  /**
   * Updates an article's status and updates all affected KV pools.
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
   * Returns all articles currently marked as `bookmarked`.
   */
  async getBookmarkedArticles(): Promise<Article[]> {
    const ids = await this.getPool(KV_KEYS.poolBookmarked);
    if (ids.length === 0) return [];

    const fetched = await Promise.all(ids.map((id) => this.getArticle(id)));
    return fetched
      .filter((a): a is Article => a !== null && a.status === 'bookmarked')
      .toSorted((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  }

  /**
   * Randomly draws up to `count` eligible articles from the target pool, respecting
   * `excludeIds`, active cooldowns, `length` & `era` filters, and preferring distinct `sourceName`s.
   * Sets a 7-day cooldown TTL on each returned article.
   */
  async drawRandomArticles(options: RandomDrawOptions): Promise<RandomDrawResult> {
    const count = Math.min(5, Math.max(1, Math.floor(options.count)));
    const tag = options.tag ?? null;
    const length = options.length ?? 'any';
    const era = options.era ?? 'any';
    const excludeIds = options.excludeIds ?? new Set<string>();
    const cooldownTtl = options.cooldownTtlSeconds ?? DEFAULT_COOLDOWN_TTL_SECONDS;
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

      // Filter out articles currently on cooldown in parallel
      const cooldownFlags = await Promise.all(batchIds.map((id) => this.isOnCooldown(id)));
      const availableIds = batchIds.filter((_, idx) => !cooldownFlags[idx]);
      if (availableIds.length === 0) continue;

      // Load candidate articles in parallel
      const loaded = await Promise.all(availableIds.map((id) => this.getArticle(id)));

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

    // Apply cooldown TTLs to all returned articles
    if (selected.length > 0) {
      await Promise.all(selected.map((article) => this.setCooldown(article.id, cooldownTtl)));
    }

    return {
      articles: selected,
      exhausted: selected.length < count,
    };
  }
}
