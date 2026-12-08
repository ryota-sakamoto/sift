import type { ArticleStatus } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchBookmarks, updateArticleStatus } from '../api';
import { BookmarksView } from '../components/BookmarksView';
import { TopBar } from '../components/TopBar';

export function BookmarksPage() {
  const navigate = useNavigate();
  const [bookmarks, setBookmarks] = useState<Article[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const data = await fetchBookmarks(controller.signal);
        setBookmarks(data.articles);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load bookmarks');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, []);

  const handleStatusChange = useCallback(async (id: string, status: ArticleStatus) => {
    setUpdatingIds((prev) => new Set(prev).add(id));
    setError(null);

    try {
      await updateArticleStatus(id, status);
      if (status !== 'bookmarked') {
        setBookmarks((prev) => prev.filter((a) => a.id !== id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update article status');
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, []);

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-900">
      <TopBar />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-medium text-rose-700 underline hover:text-rose-900"
            >
              Dismiss
            </button>
          </div>
        )}

        <BookmarksView
          articles={bookmarks}
          isLoading={isLoading}
          updatingIds={updatingIds}
          onStatusChange={handleStatusChange}
          onBackToDiscover={() => void navigate('/')}
        />
      </main>
    </div>
  );
}
