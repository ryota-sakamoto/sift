import { Hono, type Context } from 'hono';
import {
  FIXED_TAXONOMY,
  isArticleStatus,
  isTaxonomyTag,
  type TaxonomyTag,
} from '../../shared/taxonomy';
import type { EraFilter, FeedSource, LengthFilter } from '../../shared/types';
import {
  runBackfill,
  runIngestion,
  type BackfillOptions,
  type IngestDependencies,
} from '../ingest';
import { SiftKvStore } from '../kv';
import { DEFAULT_COOLDOWN_TTL_SECONDS, type Env } from '../types';

const VALID_LENGTHS: ReadonlySet<LengthFilter> = new Set(['any', 'quick', 'medium', 'deep']);
const VALID_ERAS: ReadonlySet<EraFilter> = new Set(['any', 'recent', 'classic']);

function constantTimeEquals(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function requireAdminAuth(c: Context<{ Bindings: Env }>): Response | null {
  const secret = c.env.ADMIN_SECRET;
  if (!secret) {
    return c.json({ error: 'ADMIN_SECRET is not configured on the server' }, 503);
  }
  const authHeader = c.req.header('Authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() ?? '';

  if (!provided || !constantTimeEquals(provided, secret)) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  return null;
}

export interface ApiRouteOverrides {
  ingestDeps?: IngestDependencies;
  backfillDeps?: Pick<BackfillOptions, 'classifier' | 'fetchFn'>;
  now?: () => number;
  rng?: () => number;
}

export function createApiRouter(overrides: ApiRouteOverrides = {}) {
  const api = new Hono<{ Bindings: Env }>();

  api.get('/health', (c) => {
    return c.json({ ok: true, taxonomy: FIXED_TAXONOMY });
  });

  api.get('/random', async (c) => {
    const rawCount = c.req.query('count');
    let count = 3;
    if (rawCount !== undefined && rawCount !== '') {
      const parsed = Number.parseInt(rawCount, 10);
      if (Number.isNaN(parsed) || parsed < 1) {
        return c.json({ error: 'Invalid count parameter; expected integer 1..5' }, 400);
      }
      count = Math.min(5, Math.max(1, parsed));
    }

    const rawTag = c.req.query('tag')?.trim().toLowerCase() ?? '';
    let tag: TaxonomyTag | null = null;
    if (rawTag && rawTag !== 'all' && rawTag !== 'any') {
      if (!isTaxonomyTag(rawTag)) {
        return c.json(
          { error: `Invalid tag "${rawTag}". Allowed: ${FIXED_TAXONOMY.join(', ')}` },
          400,
        );
      }
      tag = rawTag;
    }

    const rawLength = (c.req.query('length')?.trim().toLowerCase() || 'any') as LengthFilter;
    if (!VALID_LENGTHS.has(rawLength)) {
      return c.json(
        { error: 'Invalid length parameter; expected any | quick | medium | deep' },
        400,
      );
    }

    const rawEra = (c.req.query('era')?.trim().toLowerCase() || 'any') as EraFilter;
    if (!VALID_ERAS.has(rawEra)) {
      return c.json({ error: 'Invalid era parameter; expected any | recent | classic' }, 400);
    }

    const rawExclude = c.req.query('exclude') ?? '';
    const excludeIds = new Set(
      rawExclude
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    );

    const parsedTtl = Number.parseInt(c.env.COOLDOWN_TTL_SECONDS ?? '', 10);
    const cooldownTtlSeconds =
      Number.isFinite(parsedTtl) && parsedTtl >= 60 ? parsedTtl : DEFAULT_COOLDOWN_TTL_SECONDS;

    const store = new SiftKvStore(c.env.SIFT_KV);
    const result = await store.drawRandomArticles({
      count,
      tag,
      length: rawLength,
      era: rawEra,
      excludeIds,
      cooldownTtlSeconds,
      nowMs: overrides.now?.(),
      rng: overrides.rng,
    });

    return c.json(result);
  });

  api.post('/articles/:id/status', async (c) => {
    const id = c.req.param('id')?.trim();
    if (!id) {
      return c.json({ error: 'Missing article id' }, 400);
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const status =
      body &&
      typeof body === 'object' &&
      'status' in body &&
      typeof (body as { status: unknown }).status === 'string'
        ? (body as { status: string }).status.trim().toLowerCase()
        : '';

    if (!isArticleStatus(status)) {
      return c.json(
        { error: 'Invalid status; expected one of unread | done | bookmarked | muted' },
        400,
      );
    }

    const store = new SiftKvStore(c.env.SIFT_KV);
    const updated = await store.updateArticleStatus(id, status);
    if (!updated) {
      return c.json({ error: 'Article not found' }, 404);
    }

    return c.json({ article: updated });
  });

  api.get('/bookmarks', async (c) => {
    const store = new SiftKvStore(c.env.SIFT_KV);
    const articles = await store.getBookmarkedArticles();
    return c.json({ articles });
  });

  api.post('/admin/ingest', async (c) => {
    const authErr = requireAdminAuth(c);
    if (authErr) return authErr;

    let maxNewPerRun: number | undefined;
    try {
      const body = (await c.req.json()) as { maxNewPerRun?: number } | null;
      if (body && typeof body.maxNewPerRun === 'number' && body.maxNewPerRun > 0) {
        maxNewPerRun = Math.floor(body.maxNewPerRun);
      }
    } catch {
      // Empty body is fine
    }

    const summary = await runIngestion(c.env, {
      ...overrides.ingestDeps,
      ...(maxNewPerRun !== undefined ? { maxNewPerRun } : {}),
    });
    return c.json(summary);
  });

  api.post('/admin/backfill', async (c) => {
    const authErr = requireAdminAuth(c);
    if (authErr) return authErr;

    let force = false;
    let limit: number | undefined;
    try {
      const body = (await c.req.json()) as { force?: boolean; limit?: number } | null;
      if (body && typeof body.force === 'boolean') force = body.force;
      if (body && typeof body.limit === 'number' && body.limit > 0) {
        limit = Math.floor(body.limit);
      }
    } catch {
      // Empty body is fine
    }

    const summary = await runBackfill(c.env, {
      ...overrides.backfillDeps,
      force,
      limit,
    });
    return c.json(summary);
  });

  api.get('/admin/sources', async (c) => {
    const authErr = requireAdminAuth(c);
    if (authErr) return authErr;

    const store = new SiftKvStore(c.env.SIFT_KV);
    const sources = await store.getSources();
    return c.json({ sources });
  });

  api.put('/admin/sources', async (c) => {
    const authErr = requireAdminAuth(c);
    if (authErr) return authErr;

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const rawList = Array.isArray(body)
      ? body
      : body &&
          typeof body === 'object' &&
          'sources' in body &&
          Array.isArray((body as { sources: unknown }).sources)
        ? (body as { sources: unknown[] }).sources
        : null;

    if (!rawList) {
      return c.json({ error: 'Expected an array of { name, url } feed sources' }, 400);
    }

    const validated: FeedSource[] = [];
    for (const item of rawList) {
      if (!item || typeof item !== 'object') {
        return c.json({ error: 'Each source must be an object with name and url' }, 400);
      }
      const name =
        typeof (item as { name?: unknown }).name === 'string'
          ? (item as { name: string }).name.trim()
          : '';
      const url =
        typeof (item as { url?: unknown }).url === 'string'
          ? (item as { url: string }).url.trim()
          : '';
      if (!name || !/^https?:\/\//i.test(url)) {
        return c.json({ error: `Invalid feed source entry: ${JSON.stringify(item)}` }, 400);
      }
      validated.push({ name, url });
    }

    const store = new SiftKvStore(c.env.SIFT_KV);
    await store.putSources(validated);
    return c.json({ sources: validated });
  });

  return api;
}
