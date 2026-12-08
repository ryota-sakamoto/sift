import { describe, expect, it } from 'vitest';
import { CURRENT_CLASSIFIER_VERSION } from '../../shared/taxonomy';
import type {
  Article,
  BackfillSummary,
  IngestSummary,
  RandomArticlesResponse,
} from '../../shared/types';
import type { ArticleClassifier } from '../classifier';
import { createApp } from '../index';
import { KV_KEYS, SiftKvStore } from '../kv';
import { MemoryKVNamespace } from '../test-utils/mock-kv';
import type { Env } from '../types';

function makeArticle(overrides: Partial<Article> & { id: string }): Article {
  return {
    sourceName: 'Cloudflare Blog',
    title: `Article ${overrides.id}`,
    url: `https://example.com/${overrides.id}`,
    publishedAt: '2026-06-01T00:00:00.000Z',
    rawExcerpt: 'Technical deep dive excerpt.',
    readingTimeMin: 10,
    summaryOneLiner: 'Why this article is genuinely interesting.',
    articleType: 'deep-dive',
    evergreenScore: 4,
    tags: ['networking'],
    classifierVersion: CURRENT_CLASSIFIER_VERSION,
    status: 'unread',
    ...overrides,
  };
}

describe('Sift API & KV Pool behavior', () => {
  it('draws random articles with filters, cooldown TTLs, exclude list, and unique sources', async () => {
    const fixedNow = Date.parse('2026-12-08T00:00:00.000Z');
    const mockKv = new MemoryKVNamespace(() => fixedNow);
    const store = new SiftKvStore(mockKv.asKVNamespace());

    const seed: Article[] = [
      makeArticle({
        id: 'a1',
        sourceName: 'Source A',
        readingTimeMin: 3, // quick
        publishedAt: '2026-10-01T00:00:00.000Z', // recent
        tags: ['linux', 'performance'],
      }),
      makeArticle({
        id: 'a2',
        sourceName: 'Source A', // duplicate source with a1
        readingTimeMin: 10, // medium
        publishedAt: '2026-08-01T00:00:00.000Z', // recent
        tags: ['linux'],
      }),
      makeArticle({
        id: 'a3',
        sourceName: 'Source B',
        readingTimeMin: 22, // deep
        publishedAt: '2021-01-15T00:00:00.000Z', // classic (>3y)
        tags: ['linux', 'database'],
      }),
      makeArticle({
        id: 'a4',
        sourceName: 'Source C',
        readingTimeMin: 8, // medium
        publishedAt: '2020-05-10T00:00:00.000Z', // classic (>3y)
        tags: ['database'],
      }),
      makeArticle({
        id: 'news1',
        sourceName: 'Source D',
        articleType: 'news', // ineligible
        evergreenScore: 5,
        tags: ['linux'],
      }),
      makeArticle({
        id: 'low1',
        sourceName: 'Source E',
        articleType: 'deep-dive',
        evergreenScore: 2, // ineligible
        tags: ['linux'],
      }),
    ];

    for (const art of seed) {
      await store.putArticle(art);
    }
    await store.rebuildAllPools(seed);

    // Check pool eligibility strictly excludes news & evergreenScore < 3
    expect(await store.getPool(KV_KEYS.poolDefault)).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(await store.getPool(KV_KEYS.poolTag('linux'))).toEqual(['a1', 'a2', 'a3']);

    const app = createApp({ now: () => fixedNow, rng: () => 0.42 });
    const env: Env = { SIFT_KV: mockKv.asKVNamespace(), ADMIN_SECRET: 'secret123' };

    // 1. Draw 3 articles -> should prefer distinct sources (Source A, Source B, Source C)
    const res1 = await app.request('/api/random?count=3', {}, env);
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as RandomArticlesResponse;
    expect(body1.articles).toHaveLength(3);
    const sources1 = new Set(body1.articles.map((a) => a.sourceName));
    expect(sources1.size).toBe(3);

    // Verify 7-day cooldown TTL was set for each returned article
    for (const art of body1.articles) {
      const entry = mockKv.store.get(KV_KEYS.cooldown(art.id));
      expect(entry).toBeDefined();
      expect(entry?.expirationTtl).toBe(604800);
    }

    // 2. Subsequent draw skips cooled-down articles -> only 1 remaining article should return
    const res2 = await app.request('/api/random?count=3', {}, env);
    const body2 = (await res2.json()) as RandomArticlesResponse;
    expect(body2.articles).toHaveLength(1);
    expect(body2.exhausted).toBe(true);
    const returnedIds1 = new Set(body1.articles.map((a) => a.id));
    expect(returnedIds1.has(body2.articles[0]!.id)).toBe(false);

    // Clear cooldowns to test tag, length, era, and exclude filters cleanly
    for (const key of mockKv.store.keys()) {
      if (key.startsWith('cooldown:')) mockKv.store.delete(key);
    }

    // Tag + classic era filter
    const resClassic = await app.request('/api/random?tag=linux&era=classic&count=5', {}, env);
    const bodyClassic = (await resClassic.json()) as RandomArticlesResponse;
    expect(bodyClassic.articles.map((a) => a.id)).toEqual(['a3']);

    // Clear cooldowns and test length=quick
    mockKv.store.delete(KV_KEYS.cooldown('a3'));
    const resQuick = await app.request('/api/random?length=quick&count=5', {}, env);
    const bodyQuick = (await resQuick.json()) as RandomArticlesResponse;
    expect(bodyQuick.articles.map((a) => a.id)).toEqual(['a1']);

    // Exclude filter
    mockKv.store.delete(KV_KEYS.cooldown('a1'));
    const resExclude = await app.request('/api/random?length=quick&exclude=a1', {}, env);
    const bodyExclude = (await resExclude.json()) as RandomArticlesResponse;
    expect(bodyExclude.articles).toHaveLength(0);
  });

  it('updates status, removes from pools when non-unread, and lists bookmarks', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());
    const a1 = makeArticle({ id: 'art-1', tags: ['database', 'performance'] });
    await store.putArticle(a1);
    await store.syncArticlePools(a1);

    const app = createApp();
    const env: Env = { SIFT_KV: mockKv.asKVNamespace(), ADMIN_SECRET: 'secret123' };

    // Bookmark the article
    const bmRes = await app.request(
      '/api/articles/art-1/status',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'bookmarked' }),
      },
      env,
    );
    expect(bmRes.status).toBe(200);
    expect(await store.getPool(KV_KEYS.poolDefault)).toEqual([]);
    expect(await store.getPool(KV_KEYS.poolTag('database'))).toEqual([]);

    // Fetch bookmarks
    const listRes = await app.request('/api/bookmarks', {}, env);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { articles: Article[] };
    expect(listBody.articles.map((a) => a.id)).toEqual(['art-1']);

    // Return to unread -> restored to pools, removed from bookmarks
    const undoRes = await app.request(
      '/api/articles/art-1/status',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'unread' }),
      },
      env,
    );
    expect(undoRes.status).toBe(200);
    expect(await store.getPool(KV_KEYS.poolDefault)).toEqual(['art-1']);
    expect(await store.getPool(KV_KEYS.poolTag('database'))).toEqual(['art-1']);

    const listAfterUndo = (await (await app.request('/api/bookmarks', {}, env)).json()) as {
      articles: Article[];
    };
    expect(listAfterUndo.articles).toHaveLength(0);
  });

  it('protects admin endpoints and runs ingest + backfill cleanly', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());
    await store.putSources([{ name: 'Test Feed', url: 'https://feed.example.com/rss.xml' }]);

    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel><title>Test Feed</title>
        <item>
          <title>LSM Trees Under Heavy Write Load</title>
          <link>https://feed.example.com/lsm-trees</link>
          <pubDate>Mon, 01 Dec 2025 12:00:00 GMT</pubDate>
          <description>${'Compaction trade-offs in RocksDB and LevelDB. '.repeat(20)}</description>
        </item>
        <item>
          <title>Join Us at Conference 2026</title>
          <link>https://feed.example.com/conf-promo</link>
          <pubDate>Tue, 02 Dec 2025 12:00:00 GMT</pubDate>
          <description>${'Buy early bird tickets to our annual keynote. '.repeat(20)}</description>
        </item>
      </channel></rss>`;

    const mockFetch: typeof fetch = async () =>
      new Response(sampleRss, {
        status: 200,
        headers: { 'Content-Type': 'application/rss+xml' },
      });

    const mockClassifier: ArticleClassifier = {
      async classify(input) {
        if (input.title.includes('Conference')) {
          return {
            summaryOneLiner: 'Conference registration promo.',
            articleType: 'pr-event',
            evergreenScore: 1,
            tags: [],
          };
        }
        return {
          summaryOneLiner: 'Breaks down LSM compaction amplification and write stalls.',
          articleType: 'deep-dive',
          evergreenScore: 5,
          tags: ['database', 'performance'],
        };
      },
    };

    const app = createApp({
      ingestDeps: { fetchFn: mockFetch, classifier: mockClassifier, fetchFullPageWhenShort: false },
      backfillDeps: { fetchFn: mockFetch, classifier: mockClassifier },
    });
    const env: Env = { SIFT_KV: mockKv.asKVNamespace(), ADMIN_SECRET: 'super-secret' };

    // Unauthorized attempt rejected
    const unauth = await app.request('/api/admin/ingest', { method: 'POST' }, env);
    expect(unauth.status).toBe(401);

    // Authorized ingest succeeds
    const ingestRes = await app.request(
      '/api/admin/ingest',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer super-secret' },
      },
      env,
    );
    expect(ingestRes.status).toBe(200);
    const summary = (await ingestRes.json()) as IngestSummary;
    expect(summary.sourcesProcessed).toBe(1);
    expect(summary.newArticlesAdded).toBe(2);
    expect(summary.errors).toEqual([]);

    // Only the deep-dive article should be in pool:default (pr-event excluded)
    const defaultPool = await store.getPool(KV_KEYS.poolDefault);
    expect(defaultPool).toHaveLength(1);
    expect(await store.getPool(KV_KEYS.poolTag('database'))).toEqual(defaultPool);

    // Second ingest deduplicates both articles
    const ingestRes2 = await app.request(
      '/api/admin/ingest',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer super-secret' },
      },
      env,
    );
    const summary2 = (await ingestRes2.json()) as IngestSummary;
    expect(summary2.newArticlesAdded).toBe(0);
    expect(summary2.skippedExisting).toBe(2);

    // Backfill with force=true re-classifies and rebuilds pools
    const backfillRes = await app.request(
      '/api/admin/backfill',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer super-secret',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ force: true }),
      },
      env,
    );
    expect(backfillRes.status).toBe(200);
    const backfillSummary = (await backfillRes.json()) as BackfillSummary;
    expect(backfillSummary.scanned).toBe(2);
    expect(backfillSummary.reclassified).toBe(2);
    expect(backfillSummary.poolsRebuilt).toBe(true);
  });
});
