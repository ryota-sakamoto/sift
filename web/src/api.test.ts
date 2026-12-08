import { afterEach, describe, expect, it, vi } from 'vitest';
import { addSource, ApiError, fetchRandomArticles, updateArticleStatus } from './api';

describe('web api client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds /api/random query params cleanly', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ articles: [], exhausted: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await fetchRandomArticles({ count: 4, tag: 'linux', length: 'medium', era: 'classic' }, [
      'id-1',
      'id-2',
    ]);

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/random?count=4&tag=linux&length=medium&era=classic&exclude=id-1%2Cid-2',
      expect.objectContaining({ signal: undefined }),
    );
  });

  it('posts article status updates to /api/articles/:id/status', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ article: { id: 'abc', status: 'done' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await updateArticleStatus('abc', 'done');

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/articles/abc/status',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ status: 'done' }),
      }),
    );
  });

  it('throws ApiError with suggestedUrl when addSource receives 422', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          error: 'Not a feed',
          suggestedUrl: 'https://example.com/rss.xml',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    let caught: unknown;
    try {
      await addSource({ url: 'https://example.com/' });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).status).toBe(422);
    expect((caught as ApiError).suggestedUrl).toBe('https://example.com/rss.xml');
  });
});
