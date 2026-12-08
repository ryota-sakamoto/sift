import type { ArticleStatus } from '@shared/taxonomy';
import type {
  BookmarksResponse,
  RandomArticlesResponse,
  RandomQueryFilters,
  UpdateStatusResponse,
} from '@shared/types';

async function handleJsonResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = (await res.json()) as { error?: string };
      if (err?.error) message = err.error;
    } catch {
      // ignore non-json errors
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function fetchRandomArticles(
  filters: RandomQueryFilters,
  excludeIds: string[] = [],
  signal?: AbortSignal,
): Promise<RandomArticlesResponse> {
  const params = new URLSearchParams();
  params.set('count', String(filters.count));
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
