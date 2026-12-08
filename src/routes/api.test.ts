import { describe, expect, it } from 'vitest';
import type {
  AddSourceResponse,
  AdminSourcesResponse,
  Article,
  BackfillSummary,
  IngestSummary,
  RandomArticlesResponse,
} from '../../shared/types';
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
    tags: ['networking'],
    status: 'unread',
    ...overrides,
  };
}

const mockValidateFetch: typeof fetch = async (input) => {
  const url =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (url === 'https://broken.example.com/rss.xml') {
    return new Response('Not Found', { status: 404 });
  }
  if (url === 'https://blog.example.com/') {
    return new Response(
      '<html><head><link rel="alternate" type="application/rss+xml" href="/rss.xml" /></head><body>Hello</body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html' } },
    );
  }
  return new Response(
    `<?xml version="1.0"?><rss version="2.0"><channel><title>Kernel Deep Dives</title>
      <item><title>Inside epoll</title><link>https://blog.example.com/epoll</link><description>Details</description></item>
    </channel></rss>`,
    { status: 200, headers: { 'Content-Type': 'application/rss+xml' } },
  );
};

describe('Sift API & KV Pool behavior', () => {
  it('draws random articles with filters, exclude list, and unique sources without draining pool on reload', async () => {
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
        id: 'done1',
        sourceName: 'Source D',
        status: 'done', // ineligible
        tags: ['linux'],
      }),
    ];

    for (const art of seed) {
      await store.putArticle(art);
    }
    await store.rebuildAllPools(seed);

    // Check pool eligibility includes only unread articles
    expect(await store.getPool(KV_KEYS.poolDefault)).toEqual(['a1', 'a2', 'a3', 'a4']);
    expect(await store.getPool(KV_KEYS.poolTag('linux'))).toEqual(['a1', 'a2', 'a3']);

    const app = createApp({ now: () => fixedNow, rng: () => 0.42 });
    const env: Env = { SIFT_KV: mockKv.asKVNamespace() };

    // 1. Draw 3 articles -> should prefer distinct sources (Source A, Source B, Source C)
    const res1 = await app.request('/api/random?count=3', {}, env);
    expect(res1.status).toBe(200);
    const body1 = (await res1.json()) as RandomArticlesResponse;
    expect(body1.articles).toHaveLength(3);
    const sources1 = new Set(body1.articles.map((a) => a.sourceName));
    expect(sources1.size).toBe(3);

    // 2. Reloading (no exclude) does NOT lock out previously shown articles
    const resReload = await app.request('/api/random?count=3', {}, env);
    const bodyReload = (await resReload.json()) as RandomArticlesResponse;
    expect(bodyReload.articles).toHaveLength(3);
    expect(bodyReload.exhausted).toBe(false);

    // 3. Passing exclude skips the currently displayed articles
    const excludeParam = body1.articles.map((a) => a.id).join(',');
    const res2 = await app.request(`/api/random?count=3&exclude=${excludeParam}`, {}, env);
    const body2 = (await res2.json()) as RandomArticlesResponse;
    expect(body2.articles).toHaveLength(1);
    expect(body2.exhausted).toBe(true);
    const returnedIds1 = new Set(body1.articles.map((a) => a.id));
    expect(returnedIds1.has(body2.articles[0]!.id)).toBe(false);

    // Tag + classic era filter
    const resClassic = await app.request('/api/random?tag=linux&era=classic&count=5', {}, env);
    const bodyClassic = (await resClassic.json()) as RandomArticlesResponse;
    expect(bodyClassic.articles.map((a) => a.id)).toEqual(['a3']);

    // Length=quick filter
    const resQuick = await app.request('/api/random?length=quick&count=5', {}, env);
    const bodyQuick = (await resQuick.json()) as RandomArticlesResponse;
    expect(bodyQuick.articles.map((a) => a.id)).toEqual(['a1']);

    // Exclude filter
    const resExclude = await app.request('/api/random?length=quick&exclude=a1', {}, env);
    const bodyExclude = (await resExclude.json()) as RandomArticlesResponse;
    expect(bodyExclude.articles).toHaveLength(0);
  });

  it('updates status between done and unread and keeps pools in sync', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());
    const a1 = makeArticle({ id: 'art-1', tags: ['database', 'performance'] });
    await store.putArticle(a1);
    await store.syncArticlePools(a1);

    const app = createApp();
    const env: Env = { SIFT_KV: mockKv.asKVNamespace() };

    // Mark done -> removed from pools
    const doneRes = await app.request(
      '/api/articles/art-1/status',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      },
      env,
    );
    expect(doneRes.status).toBe(200);
    expect(await store.getPool(KV_KEYS.poolDefault)).toEqual([]);
    expect(await store.getPool(KV_KEYS.poolTag('database'))).toEqual([]);

    // Return to unread -> restored to pools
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
  });

  it('runs admin ingest and backfill deterministically without any LLM', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());
    await store.putSources([
      { name: 'Test Feed', url: 'https://feed.example.com/rss.xml', tags: ['architecture'] },
    ]);

    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel><title>Test Feed</title>
        <item>
          <title>LSM Trees Under Heavy Write Load</title>
          <link>https://feed.example.com/lsm-trees</link>
          <pubDate>Mon, 01 Dec 2025 12:00:00 GMT</pubDate>
          <category>Database</category>
          <description>${'LSM compaction and write latency benchmarks in RocksDB. '.repeat(15)}</description>
        </item>
        <item>
          <title>Lessons From Scaling Our Team</title>
          <link>https://feed.example.com/scaling-team</link>
          <pubDate>Tue, 02 Dec 2025 12:00:00 GMT</pubDate>
          <description>${'Practical notes on engineering culture and weekly planning. '.repeat(15)}</description>
        </item>
      </channel></rss>`;

    const mockFetch: typeof fetch = async () =>
      new Response(sampleRss, {
        status: 200,
        headers: { 'Content-Type': 'application/rss+xml' },
      });

    const app = createApp({
      ingestDeps: { fetchFn: mockFetch, fetchFullPageWhenShort: false },
    });
    const env: Env = { SIFT_KV: mockKv.asKVNamespace() };

    // Ingest succeeds
    const ingestRes = await app.request(
      '/api/admin/ingest',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
      env,
    );
    expect(ingestRes.status).toBe(200);
    const summary = (await ingestRes.json()) as IngestSummary;
    expect(summary.sourcesProcessed).toBe(1);
    expect(summary.newArticlesAdded).toBe(2);
    expect(summary.errors).toEqual([]);

    // Both unread articles are in pool:default; feed tag ('architecture') fills remaining slots up to 3
    const defaultPool = await store.getPool(KV_KEYS.poolDefault);
    expect(defaultPool).toHaveLength(2);
    expect(await store.getPool(KV_KEYS.poolTag('database'))).toHaveLength(1);
    expect(await store.getPool(KV_KEYS.poolTag('architecture'))).toHaveLength(2);

    // Second ingest deduplicates both articles
    const ingestRes2 = await app.request(
      '/api/admin/ingest',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
      env,
    );
    const summary2 = (await ingestRes2.json()) as IngestSummary;
    expect(summary2.newArticlesAdded).toBe(0);
    expect(summary2.skippedExisting).toBe(2);

    // Backfill re-derives tags & rebuilds pools cleanly
    const backfillRes = await app.request('/api/admin/backfill', { method: 'POST' }, env);
    expect(backfillRes.status).toBe(200);
    const backfillSummary = (await backfillRes.json()) as BackfillSummary;
    expect(backfillSummary.scanned).toBe(2);
    expect(backfillSummary.poolsRebuilt).toBe(true);

    // GET /api/admin/sources includes totalFeeds, totalArticles, and per-source counts
    const sourcesRes = await app.request('/api/admin/sources', {}, env);
    expect(sourcesRes.status).toBe(200);
    const sourcesBody = (await sourcesRes.json()) as AdminSourcesResponse;
    expect(sourcesBody.stats).toEqual({
      totalFeeds: 1,
      totalArticles: 2,
      articleCountBySource: { 'Test Feed': 2 },
    });
  });

  it('validates RSS/Atom feeds before adding via POST /api/admin/sources', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());
    await store.putSources([{ name: 'Existing', url: 'https://existing.example.com/rss.xml' }]);

    const app = createApp({ validateFetchFn: mockValidateFetch });
    const env: Env = { SIFT_KV: mockKv.asKVNamespace() };

    // 1. 404 feed rejected with 422 and not saved
    const badRes = await app.request(
      '/api/admin/sources',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://broken.example.com/rss.xml' }),
      },
      env,
    );
    expect(badRes.status).toBe(422);
    expect(await store.getSources()).toHaveLength(1);

    // 2. HTML homepage rejected with 422 and returns discovered suggestedUrl
    const htmlRes = await app.request(
      '/api/admin/sources',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://blog.example.com/' }),
      },
      env,
    );
    expect(htmlRes.status).toBe(422);
    const htmlBody = (await htmlRes.json()) as { suggestedUrl?: string };
    expect(htmlBody.suggestedUrl).toBe('https://blog.example.com/rss.xml');

    // 3. Valid RSS feed added with auto-detected feed title and auto-derived feed tags when omitted
    const okRes = await app.request(
      '/api/admin/sources',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://blog.example.com/rss.xml' }),
      },
      env,
    );
    expect(okRes.status).toBe(201);
    const okBody = (await okRes.json()) as AddSourceResponse;
    expect(okBody.source.name).toBe('Kernel Deep Dives');
    expect(okBody.source.tags).toEqual(['linux']);
    expect(okBody.validation.inferredTags).toEqual(['linux']);
    expect(okBody.validation.itemCount).toBe(1);
    expect(okBody.sources).toHaveLength(2);

    // 4. Manual tags override auto-derived feed tags when explicitly provided
    const manualRes = await app.request(
      '/api/admin/sources',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: 'https://blog.example.com/custom.xml',
          tags: ['networking'],
        }),
      },
      env,
    );
    expect(manualRes.status).toBe(201);
    const manualBody = (await manualRes.json()) as AddSourceResponse;
    expect(manualBody.source.tags).toEqual(['networking']);

    // 5. Duplicate URL rejected with 409
    const dupRes = await app.request(
      '/api/admin/sources',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://blog.example.com/rss.xml' }),
      },
      env,
    );
    expect(dupRes.status).toBe(409);
  });

  it('batch-syncs pools accurately and rejects invalid query parameters with 400', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());

    const batch = [
      makeArticle({ id: 'b1', tags: ['linux', 'security'], status: 'unread' }),
      makeArticle({ id: 'b2', tags: ['linux'], status: 'unread' }),
      makeArticle({ id: 'b3', tags: ['linux'], status: 'done' }),
    ];
    for (const art of batch) {
      await store.putArticle(art);
    }
    await store.syncArticlePools(batch);

    expect(await store.getPool(KV_KEYS.poolDefault)).toEqual(['b1', 'b2']);
    expect(await store.getPool(KV_KEYS.poolTag('linux'))).toEqual(['b1', 'b2']);
    expect(await store.getPool(KV_KEYS.poolTag('security'))).toEqual(['b1']);

    const app = createApp();
    const env: Env = { SIFT_KV: mockKv.asKVNamespace() };
    const invalidTagRes = await app.request('/api/random?tag=unknown-topic', {}, env);
    expect(invalidTagRes.status).toBe(400);
    const invalidLengthRes = await app.request('/api/random?length=marathon', {}, env);
    expect(invalidLengthRes.status).toBe(400);
  });

  it('backfills untagged feeds via pluggable feedTagger without overwriting manually tagged feeds', async () => {
    const mockKv = new MemoryKVNamespace();
    const store = new SiftKvStore(mockKv.asKVNamespace());

    await store.putSources([
      { name: 'Untagged Feed', url: 'https://untagged.example.com/rss.xml' },
      { name: 'Manual Feed', url: 'https://manual.example.com/rss.xml', tags: ['security'] },
    ]);

    const untaggedArticle = makeArticle({
      id: 'u1',
      sourceName: 'Untagged Feed',
      title: 'A General Engineering Reflection',
      rawExcerpt: 'Thoughts on building software over a decade.',
      tags: [],
    });
    await store.putArticle(untaggedArticle);
    await store.syncArticlePools(untaggedArticle);

    const app = createApp({
      feedTagger: async ({ feedTitle }) =>
        feedTitle === 'Untagged Feed' ? ['compilers', 'performance'] : ['linux'],
    });
    const env: Env = { SIFT_KV: mockKv.asKVNamespace() };

    const res = await app.request('/api/admin/backfill', { method: 'POST' }, env);
    expect(res.status).toBe(200);
    const summary = (await res.json()) as BackfillSummary;
    expect(summary.feedsTagged).toBe(1);
    expect(summary.updated).toBe(1);

    const updatedSources = await store.getSources();
    expect(updatedSources).toEqual([
      {
        name: 'Untagged Feed',
        url: 'https://untagged.example.com/rss.xml',
        tags: ['compilers', 'performance'],
      },
      { name: 'Manual Feed', url: 'https://manual.example.com/rss.xml', tags: ['security'] },
    ]);
    expect(await store.getPool(KV_KEYS.poolTag('compilers'))).toEqual(['u1']);
    expect(await store.getPool(KV_KEYS.poolTag('performance'))).toEqual(['u1']);
  });
});
