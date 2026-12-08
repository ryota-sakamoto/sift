import type { ArticleStatus } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { Bookmark } from 'lucide-react';
import { ArticleCard } from './ArticleCard';

interface BookmarksViewProps {
  articles: Article[];
  isLoading: boolean;
  updatingIds: Set<string>;
  onStatusChange: (id: string, status: ArticleStatus) => void;
  onBackToDiscover: () => void;
}

export function BookmarksView({
  articles,
  isLoading,
  updatingIds,
  onStatusChange,
  onBackToDiscover,
}: BookmarksViewProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="h-56 animate-pulse rounded-xl border border-zinc-200/80 bg-white p-5"
          >
            <div className="mb-3 h-3 w-1/3 rounded bg-zinc-200/80" />
            <div className="mb-2 h-5 w-5/6 rounded bg-zinc-200" />
            <div className="mb-4 h-4 w-full rounded bg-zinc-100" />
            <div className="h-4 w-2/3 rounded bg-zinc-100" />
          </div>
        ))}
      </div>
    );
  }

  if (articles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-white/70 px-6 py-16 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
          <Bookmark className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <h2 className="text-base font-semibold text-zinc-900">No bookmarks yet</h2>
        <p className="mt-1 max-w-sm text-sm text-zinc-500">
          Save articles you want to revisit later and they&apos;ll appear here.
        </p>
        <button
          type="button"
          onClick={onBackToDiscover}
          className="mt-5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800"
        >
          Back to Discover
        </button>
      </div>
    );
  }

  return (
    <section aria-label="Bookmarked articles" className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-sm font-semibold tracking-wide text-zinc-500 uppercase">
          Saved Bookmarks
        </h1>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {articles.map((article) => (
          <ArticleCard
            key={article.id}
            article={article}
            mode="bookmark"
            isUpdating={updatingIds.has(article.id)}
            onStatusChange={onStatusChange}
          />
        ))}
      </div>
    </section>
  );
}
