import type { ArticleStatus, TaxonomyTag } from '@shared/taxonomy';
import type { Article, RandomQueryFilters } from '@shared/types';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBookmarks, fetchRandomArticles, updateArticleStatus } from './api';
import { ArticleCard } from './components/ArticleCard';
import { BookmarksView } from './components/BookmarksView';
import { FilterBar } from './components/FilterBar';
import { TopBar, type ActiveView } from './components/TopBar';

const DEFAULT_FILTERS: RandomQueryFilters = {
  count: 3,
  tag: null,
  length: 'any',
  era: 'any',
};

export function App() {
  const [view, setView] = useState<ActiveView>('discover');
  const [filters, setFilters] = useState<RandomQueryFilters>(DEFAULT_FILTERS);
  const [articles, setArticles] = useState<Article[]>([]);
  const [dismissedMap, setDismissedMap] = useState<
    Record<string, Exclude<ArticleStatus, 'unread'>>
  >({});
  const [bookmarks, setBookmarks] = useState<Article[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isBookmarksLoading, setIsBookmarksLoading] = useState(false);
  const [isLuckyLoading, setIsLuckyLoading] = useState(false);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [luckyNotice, setLuckyNotice] = useState<{ title: string; url: string } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadRandom = useCallback(
    async (nextFilters: RandomQueryFilters, excludeIds: string[] = []) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);
      setLuckyNotice(null);

      try {
        const data = await fetchRandomArticles(nextFilters, excludeIds, controller.signal);
        setArticles(data.articles);
        setDismissedMap({});
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load articles');
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  const loadBookmarks = useCallback(async () => {
    setIsBookmarksLoading(true);
    setError(null);
    try {
      const data = await fetchBookmarks();
      setBookmarks(data.articles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bookmarks');
    } finally {
      setIsBookmarksLoading(false);
    }
  }, []);

  // Initial load on mount
  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;

    void (async () => {
      try {
        const data = await fetchRandomArticles(DEFAULT_FILTERS, [], controller.signal);
        setArticles(data.articles);
        setDismissedMap({});
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load articles');
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, []);

  const handleFilterChange = useCallback(
    (nextFilters: RandomQueryFilters) => {
      setFilters(nextFilters);
      void loadRandom(nextFilters, []);
    },
    [loadRandom],
  );

  const handleReroll = useCallback(() => {
    void loadRandom(
      filters,
      articles.map((a) => a.id),
    );
  }, [filters, articles, loadRandom]);

  const handleLucky = useCallback(async () => {
    setIsLuckyLoading(true);
    setError(null);
    setLuckyNotice(null);

    // Open blank window synchronously during user click to avoid popup blockers
    const popup = window.open('', '_blank');
    if (popup) {
      popup.opener = null;
    }

    try {
      const data = await fetchRandomArticles(
        { ...filters, count: 1 },
        articles.map((a) => a.id),
      );
      const picked = data.articles[0];
      if (!picked) {
        popup?.close();
        setError('No matching articles available for "I\'m Feeling Lucky" right now.');
        return;
      }

      if (popup && !popup.closed) {
        popup.location.href = picked.url;
      } else {
        setLuckyNotice({ title: picked.title, url: picked.url });
      }
    } catch (err) {
      popup?.close();
      setError(err instanceof Error ? err.message : 'Failed to fetch a lucky article');
    } finally {
      setIsLuckyLoading(false);
    }
  }, [filters, articles]);

  const handleViewChange = useCallback(
    (nextView: ActiveView) => {
      setView(nextView);
      setError(null);
      if (nextView === 'bookmarks') {
        void loadBookmarks();
      }
    },
    [loadBookmarks],
  );

  const handleStatusChange = useCallback(
    async (id: string, status: ArticleStatus) => {
      setUpdatingIds((prev) => new Set(prev).add(id));
      setError(null);

      try {
        await updateArticleStatus(id, status);

        if (view === 'discover') {
          setDismissedMap((prev) => {
            const next = { ...prev };
            if (status === 'unread') {
              delete next[id];
            } else {
              next[id] = status;
            }
            return next;
          });
        } else {
          // In bookmarks view, any status change other than bookmarked removes it from the list
          if (status !== 'bookmarked') {
            setBookmarks((prev) => prev.filter((a) => a.id !== id));
          }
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
    },
    [view],
  );

  const handleTagBadgeClick = useCallback(
    (tag: TaxonomyTag) => {
      const nextFilters: RandomQueryFilters = {
        ...filters,
        tag: filters.tag === tag ? null : tag,
      };
      handleFilterChange(nextFilters);
    },
    [filters, handleFilterChange],
  );

  // Global keyboard shortcut: press `r` to reroll in Discover view
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (view !== 'discover') return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        if (!isLoading) {
          handleReroll();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view, isLoading, handleReroll]);

  const hasActiveFilters =
    filters.tag !== null || filters.length !== 'any' || filters.era !== 'any';

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-900">
      <TopBar
        view={view}
        onChangeView={handleViewChange}
        onReroll={handleReroll}
        onLucky={handleLucky}
        isLoading={isLoading}
        isLuckyLoading={isLuckyLoading}
      />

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

        {luckyNotice && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span>
              Popup was blocked. Open your lucky pick:{' '}
              <a
                href={luckyNotice.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline"
              >
                {luckyNotice.title}
              </a>
            </span>
            <button
              type="button"
              onClick={() => setLuckyNotice(null)}
              className="text-xs font-medium text-amber-800 underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {view === 'discover' ? (
          <>
            <FilterBar filters={filters} onChange={handleFilterChange} disabled={isLoading} />

            {isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: filters.count }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex h-64 animate-pulse flex-col justify-between rounded-xl border border-zinc-200/80 bg-white p-5"
                  >
                    <div>
                      <div className="mb-3 flex justify-between">
                        <div className="h-3 w-28 rounded bg-zinc-200/80" />
                        <div className="h-4 w-10 rounded-full bg-zinc-100" />
                      </div>
                      <div className="mb-2 h-5 w-11/12 rounded bg-zinc-200" />
                      <div className="mb-4 h-5 w-2/3 rounded bg-zinc-200" />
                      <div className="mb-2 h-3.5 w-full rounded bg-zinc-100" />
                      <div className="h-3.5 w-5/6 rounded bg-zinc-100" />
                    </div>
                    <div className="flex gap-2 border-t border-zinc-100 pt-3">
                      <div className="h-7 flex-1 rounded-lg bg-zinc-100" />
                      <div className="h-7 flex-1 rounded-lg bg-zinc-100" />
                      <div className="h-7 w-16 rounded-lg bg-zinc-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : articles.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-white/70 px-6 py-16 text-center">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
                  <SlidersHorizontal className="h-5 w-5" strokeWidth={1.75} />
                </div>
                <h2 className="text-base font-semibold text-zinc-900">
                  No articles match right now
                </h2>
                <p className="mt-1 max-w-md text-sm text-zinc-500">
                  {hasActiveFilters
                    ? 'Try relaxing a filter, or reroll after new feeds are ingested.'
                    : 'Your pool is empty or all eligible articles are currently on 7-day cooldown. Trigger ingestion via /api/admin/ingest to populate KV.'}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => handleFilterChange(DEFAULT_FILTERS)}
                      className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50"
                    >
                      Reset filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleReroll}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Try Reroll
                  </button>
                </div>
              </div>
            ) : (
              <section
                aria-label="Curated article hand"
                className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
              >
                {articles.map((article) => (
                  <ArticleCard
                    key={article.id}
                    article={article}
                    dismissedAs={dismissedMap[article.id]}
                    isUpdating={updatingIds.has(article.id)}
                    onStatusChange={handleStatusChange}
                    onTagClick={handleTagBadgeClick}
                  />
                ))}
              </section>
            )}
          </>
        ) : (
          <BookmarksView
            articles={bookmarks}
            isLoading={isBookmarksLoading}
            updatingIds={updatingIds}
            onStatusChange={handleStatusChange}
            onBackToDiscover={() => handleViewChange('discover')}
          />
        )}
      </main>
    </div>
  );
}
