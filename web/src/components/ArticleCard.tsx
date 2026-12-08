import {
  ARTICLE_TYPE_LABELS,
  type ArticleStatus,
  type ArticleType,
  type TaxonomyTag,
} from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { ArrowUpRight, Bookmark, Check, Clock, EyeOff, RotateCcw } from 'lucide-react';

interface ArticleCardProps {
  article: Article;
  dismissedAs?: Exclude<ArticleStatus, 'unread'>;
  isUpdating?: boolean;
  onStatusChange: (id: string, status: ArticleStatus) => void;
  onTagClick?: (tag: TaxonomyTag) => void;
  mode?: 'discover' | 'bookmark';
}

const TYPE_STYLES: Record<ArticleType, string> = {
  'deep-dive': 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
  postmortem: 'bg-rose-50 text-rose-700 border-rose-200/70',
  tutorial: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
  opinion: 'bg-amber-50 text-amber-800 border-amber-200/70',
  news: 'bg-zinc-100 text-zinc-600 border-zinc-200',
  'pr-event': 'bg-zinc-100 text-zinc-500 border-zinc-200',
};

const DISMISSED_COPY: Record<Exclude<ArticleStatus, 'unread'>, string> = {
  bookmarked: 'Saved to Bookmarks',
  done: 'Marked as done',
  muted: 'Muted from future rolls',
};

function formatYearMonth(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function ArticleCard({
  article,
  dismissedAs,
  isUpdating = false,
  onStatusChange,
  onTagClick,
  mode = 'discover',
}: ArticleCardProps) {
  if (mode === 'discover' && dismissedAs) {
    return (
      <article className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 p-6 text-center">
        <p className="text-sm font-medium text-zinc-600">{DISMISSED_COPY[dismissedAs]}</p>
        <p className="line-clamp-1 max-w-full text-xs text-zinc-400">{article.title}</p>
        <button
          type="button"
          disabled={isUpdating}
          onClick={() => onStatusChange(article.id, 'unread')}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Undo
        </button>
      </article>
    );
  }

  return (
    <article className="group flex h-full flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-2xs transition duration-150 hover:border-zinc-300 hover:shadow-sm">
      <div>
        {/* Source, YYYY-MM, Reading Time */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-zinc-700">{article.sourceName}</span>
            <span aria-hidden="true" className="text-zinc-300">
              ·
            </span>
            <time dateTime={article.publishedAt} className="shrink-0 font-mono text-[11px]">
              {formatYearMonth(article.publishedAt)}
            </time>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
            <Clock className="h-3 w-3 text-zinc-400" strokeWidth={2} />
            {article.readingTimeMin}m
          </span>
        </div>

        {/* Clickable Title */}
        <h2 className="mb-2.5 text-[17px] leading-snug font-semibold tracking-tight text-zinc-900">
          <a
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-start gap-1 decoration-zinc-300 underline-offset-4 hover:text-zinc-700 hover:underline focus:outline-none"
          >
            <span>{article.title}</span>
            <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400 opacity-70 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-700 group-hover:opacity-100" />
          </a>
        </h2>

        {/* 1-line LLM Summary */}
        <p className="mb-4 text-sm leading-relaxed text-zinc-600">{article.summaryOneLiner}</p>
      </div>

      <div className="space-y-4">
        {/* Article Type & Fixed Taxonomy Tags */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${TYPE_STYLES[article.articleType]}`}
          >
            {ARTICLE_TYPE_LABELS[article.articleType]}
          </span>
          {article.tags.map((tag) =>
            onTagClick ? (
              <button
                key={tag}
                type="button"
                onClick={() => onTagClick(tag)}
                className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-600 transition hover:bg-zinc-200 hover:text-zinc-900"
                title={`Filter by #${tag}`}
              >
                #{tag}
              </button>
            ) : (
              <span
                key={tag}
                className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-600"
              >
                #{tag}
              </span>
            ),
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1.5 border-t border-zinc-100 pt-3">
          {mode === 'discover' ? (
            <>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onStatusChange(article.id, 'bookmarked')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-800 disabled:opacity-50"
              >
                <Bookmark className="h-3.5 w-3.5" strokeWidth={2} />
                Bookmark
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onStatusChange(article.id, 'done')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-800 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                Done
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onStatusChange(article.id, 'muted')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-500 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-50"
                title="Mute this article permanently"
              >
                <EyeOff className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Mute</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onStatusChange(article.id, 'done')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-800 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2} />
                Mark Done
              </button>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => onStatusChange(article.id, 'unread')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                Return to Pool
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
