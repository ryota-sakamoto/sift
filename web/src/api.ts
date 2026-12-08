import type { ArticleStatus, TaxonomyTag } from '@shared/taxonomy';
import type { FeedSource, RandomQueryFilters } from '@shared/types';
import { hc, type ClientResponse } from 'hono/client';
import type { ApiAppType } from '../../src/routes/api';

const apiClient = hc<ApiAppType>('/api', {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init),
});

export class ApiError extends Error {
  readonly status: number;
  readonly suggestedUrl?: string;

  constructor(message: string, status: number, suggestedUrl?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.suggestedUrl = suggestedUrl;
  }
}

async function parseError(res: ClientResponse<unknown>): Promise<ApiError> {
  let message = `Request failed (${res.status})`;
  let suggestedUrl: string | undefined;
  try {
    const err = (await res.json()) as { error?: string; suggestedUrl?: string };
    if (err?.error) message = err.error;
    if (err?.suggestedUrl) suggestedUrl = err.suggestedUrl;
  } catch {
    // ignore non-json errors
  }
  return new ApiError(message, res.status, suggestedUrl);
}

export async function fetchRandomArticles(
  filters: RandomQueryFilters,
  excludeIds: string[] = [],
  count = 3,
  signal?: AbortSignal,
) {
  const query: {
    count: string;
    tag?: string;
    length?: string;
    era?: string;
    exclude?: string;
  } = { count: String(count) };
  if (filters.tag) query.tag = filters.tag;
  if (filters.length !== 'any') query.length = filters.length;
  if (filters.era !== 'any') query.era = filters.era;
  if (excludeIds.length > 0) query.exclude = excludeIds.join(',');

  const res = await apiClient.random.$get({ query }, { init: { signal } });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function updateArticleStatus(id: string, status: ArticleStatus) {
  const res = await apiClient.articles[':id'].status.$post({
    param: { id },
    json: { status },
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function fetchBookmarks(signal?: AbortSignal) {
  const res = await apiClient.bookmarks.$get(undefined, { init: { signal } });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function fetchSources(signal?: AbortSignal) {
  const res = await apiClient.admin.sources.$get(undefined, { init: { signal } });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function addSource(input: { name?: string; url: string; tags?: TaxonomyTag[] }) {
  const res = await apiClient.admin.sources.$post({ json: input });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function saveSources(sources: FeedSource[]) {
  const res = await apiClient.admin.sources.$put({ json: { sources } });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function triggerIngest(maxNewPerRun?: number) {
  const res = await apiClient.admin.ingest.$post({
    json: maxNewPerRun ? { maxNewPerRun } : {},
  });
  if (!res.ok) throw await parseError(res);
  return res.json();
}

export async function triggerBackfill() {
  const res = await apiClient.admin.backfill.$post();
  if (!res.ok) throw await parseError(res);
  return res.json();
}
