import { zValidator } from '@hono/zod-validator';
import { Hono, type Context } from 'hono';
import {
  addSourceBodySchema,
  ingestBodySchema,
  putSourcesBodySchema,
  randomQuerySchema,
  updateStatusBodySchema,
  validateSourceBodySchema,
} from '../../shared/schemas';
import { FIXED_TAXONOMY, isTaxonomyTag, type TaxonomyTag } from '../../shared/taxonomy';
import type { EraFilter, FeedSource, LengthFilter } from '../../shared/types';
import { runBackfill, runIngestion, type IngestDependencies } from '../ingest';
import { SiftKvStore } from '../kv';
import { canonicalizeUrl, validateFeedUrl } from '../rss';
import type { Env } from '../types';

export interface ApiRouteOverrides {
  ingestDeps?: IngestDependencies;
  validateFetchFn?: typeof fetch;
  now?: () => number;
  rng?: () => number;
}

function formatZodError(
  result:
    | { success: true }
    | { success: false; error: { issues: ReadonlyArray<{ message?: string }> } },
  c: Context,
) {
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    return c.json({ error: firstIssue?.message ?? 'Invalid request payload' }, 400);
  }
  return undefined;
}

export function createApiRouter(overrides: ApiRouteOverrides = {}) {
  return new Hono<{ Bindings: Env }>()
    .get('/health', (c) => {
      return c.json({ ok: true as const, taxonomy: FIXED_TAXONOMY }, 200);
    })
    .get('/random', zValidator('query', randomQuerySchema, formatZodError), async (c) => {
      const query = c.req.valid('query');

      const count =
        query.count !== undefined && query.count !== ''
          ? Math.min(5, Math.max(1, Number.parseInt(query.count, 10)))
          : 3;

      const rawTag = query.tag?.trim().toLowerCase() ?? '';
      const tag: TaxonomyTag | null =
        rawTag && rawTag !== 'all' && rawTag !== 'any' && isTaxonomyTag(rawTag) ? rawTag : null;

      const length = (query.length?.trim().toLowerCase() || 'any') as LengthFilter;
      const era = (query.era?.trim().toLowerCase() || 'any') as EraFilter;
      const excludeIds = new Set(
        (query.exclude ?? '')
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean),
      );

      const store = new SiftKvStore(c.env.SIFT_KV);
      const result = await store.drawRandomArticles({
        count,
        tag,
        length,
        era,
        excludeIds,
        nowMs: overrides.now?.(),
        rng: overrides.rng,
      });

      return c.json(result, 200);
    })
    .post(
      '/articles/:id/status',
      zValidator('json', updateStatusBodySchema, formatZodError),
      async (c) => {
        const id = c.req.param('id')?.trim();
        if (!id) {
          return c.json({ error: 'Missing article id' }, 400);
        }

        const { status } = c.req.valid('json');
        const store = new SiftKvStore(c.env.SIFT_KV);
        const updated = await store.updateArticleStatus(id, status);
        if (!updated) {
          return c.json({ error: 'Article not found' }, 404);
        }

        return c.json({ article: updated }, 200);
      },
    )
    .get('/bookmarks', async (c) => {
      const store = new SiftKvStore(c.env.SIFT_KV);
      const articles = await store.getBookmarkedArticles();
      return c.json({ articles }, 200);
    })
    .post('/admin/ingest', zValidator('json', ingestBodySchema, formatZodError), async (c) => {
      const { maxNewPerRun } = c.req.valid('json');
      const summary = await runIngestion(c.env, {
        ...overrides.ingestDeps,
        ...(maxNewPerRun !== undefined ? { maxNewPerRun } : {}),
      });
      return c.json(summary, 200);
    })
    .post('/admin/backfill', async (c) => {
      const summary = await runBackfill(c.env);
      return c.json(summary, 200);
    })
    .get('/admin/sources', async (c) => {
      const store = new SiftKvStore(c.env.SIFT_KV);
      const [sources, articleStats] = await Promise.all([
        store.getSources(),
        store.getArticleStatsBySource(),
      ]);
      return c.json(
        {
          sources,
          stats: {
            totalFeeds: sources.length,
            totalArticles: articleStats.totalArticles,
            articleCountBySource: articleStats.articleCountBySource,
          },
        },
        200,
      );
    })
    .post(
      '/admin/sources/validate',
      zValidator('json', validateSourceBodySchema, formatZodError),
      async (c) => {
        const { url } = c.req.valid('json');
        const result = await validateFeedUrl(url, overrides.validateFetchFn);
        if (!result.valid) {
          return c.json(result, 422);
        }
        return c.json(result, 200);
      },
    )
    .post('/admin/sources', zValidator('json', addSourceBodySchema, formatZodError), async (c) => {
      const { name: rawName, url, tags } = c.req.valid('json');

      const store = new SiftKvStore(c.env.SIFT_KV);
      const existing = await store.getSources();
      const canonicalTarget = canonicalizeUrl(url);
      if (existing.some((s) => canonicalizeUrl(s.url) === canonicalTarget)) {
        return c.json({ error: 'A feed with this URL is already configured.' }, 409);
      }

      const validation = await validateFeedUrl(url, overrides.validateFetchFn);
      if (!validation.valid) {
        return c.json(
          {
            error: validation.error ?? 'Feed validation failed.',
            ...(validation.suggestedUrl ? { suggestedUrl: validation.suggestedUrl } : {}),
          },
          422,
        );
      }

      const fallbackHost = (() => {
        try {
          return new URL(url).hostname.replace(/^www\./, '');
        } catch {
          return url;
        }
      })();

      const name = rawName || validation.feedTitle || fallbackHost;
      const source: FeedSource = tags && tags.length > 0 ? { name, url, tags } : { name, url };
      const sources = [...existing, source];
      await store.putSources(sources);

      return c.json(
        {
          source,
          sources,
          validation: {
            feedTitle: validation.feedTitle,
            itemCount: validation.itemCount ?? 0,
            sampleTitle: validation.sampleTitle,
          },
        },
        201,
      );
    })
    .put('/admin/sources', zValidator('json', putSourcesBodySchema, formatZodError), async (c) => {
      const body = c.req.valid('json');
      const list = Array.isArray(body) ? body : body.sources;
      const validated: FeedSource[] = list.map((item) =>
        item.tags && item.tags.length > 0
          ? { name: item.name, url: item.url, tags: item.tags }
          : { name: item.name, url: item.url },
      );

      const store = new SiftKvStore(c.env.SIFT_KV);
      await store.putSources(validated);
      return c.json({ sources: validated }, 200);
    });
}

export type ApiAppType = ReturnType<typeof createApiRouter>;
