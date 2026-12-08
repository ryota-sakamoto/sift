import type { ArticleStatus, TaxonomyTag } from '@shared/taxonomy';
import type {
  AddSourceResponse,
  AdminSourcesResponse,
  BackfillSummary,
  BookmarksResponse,
  FeedSource,
  IngestSummary,
  RandomArticlesResponse,
  RandomQueryFilters,
  UpdateStatusResponse,
} from '@shared/types';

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

async function handleJsonResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let suggestedUrl: string | undefined;
    try {
      const err = (await res.json()) as { error?: string; suggestedUrl?: string };
      if (err?.error) message = err.error;
      if (err?.suggestedUrl) suggestedUrl = err.suggestedUrl;
    } catch {
      // ignore non-json errors
    }
    throw new ApiError(message, res.status, suggestedUrl);
  }
  return (await res.json()) as T;
}

export async function fetchRandomArticles(
  filters: RandomQueryFilters,
  excludeIds: string[] = [],
  count = 3,
  signal?: AbortSignal,
): Promise<RandomArticlesResponse> {
  const params = new URLSearchParams();
  params.set('count', String(count));
  if (filters.tag) params.set('tag', filters.tag);
  if (filters.length !== 'any') params.set('length', filters.length);
  if (filters.era !== 'any') params.set('era', filters.era);
  if (excludeIds.length > 0) params.set('exclude', excludeIds.join(','));

  const res = await fetch(`/api/random?${params.toString()}`, { signal });
  return handleJsonResponse<RandomArticlesResponse>(res);
}

export async function updateArticleStatus(
  id: string,
  status: ArticleStatus,
): Promise<UpdateStatusResponse> {
  const res = await fetch(`/api/articles/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return handleJsonResponse<UpdateStatusResponse>(res);
}

export async function fetchBookmarks(signal?: AbortSignal): Promise<BookmarksResponse> {
  const res = await fetch('/api/bookmarks', { signal });
  return handleJsonResponse<BookmarksResponse>(res);
}

export async function fetchSources(signal?: AbortSignal): Promise<AdminSourcesResponse> {
  const res = await fetch('/api/admin/sources', { signal });
  return handleJsonResponse<AdminSourcesResponse>(res);
}

export async function addSource(input: {
  name?: string;
  url: string;
  tags?: TaxonomyTag[];
}): Promise<AddSourceResponse> {
  const res = await fetch('/api/admin/sources', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return handleJsonResponse<AddSourceResponse>(res);
}

export async function saveSources(sources: FeedSource[]): Promise<{ sources: FeedSource[] }> {
  const res = await fetch('/api/admin/sources', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources }),
  });
  return handleJsonResponse<{ sources: FeedSource[] }>(res);
}

export async function triggerIngest(maxNewPerRun?: number): Promise<IngestSummary> {
  const res = await fetch('/api/admin/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(maxNewPerRun ? { maxNewPerRun } : {}),
  });
  return handleJsonResponse<IngestSummary>(res);
}

export async function triggerBackfill(): Promise<BackfillSummary> {
  const res = await fetch('/api/admin/backfill', {
    method: 'POST',
  });
  return handleJsonResponse<BackfillSummary>(res);
}
