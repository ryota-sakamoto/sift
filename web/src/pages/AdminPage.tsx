import {
  FIXED_TAXONOMY,
  MAX_TAGS_PER_ARTICLE,
  TAXONOMY_LABELS,
  type TaxonomyTag,
} from '@shared/taxonomy';
import type { BackfillSummary, FeedSource, IngestSummary } from '@shared/types';
import { ArrowUpRight, Download, Plus, RefreshCw, Rss, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { fetchSources, saveSources, triggerBackfill, triggerIngest } from '../api';
import { TopBar } from '../components/TopBar';

export function AdminPage() {
  const [sources, setSources] = useState<FeedSource[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newTags, setNewTags] = useState<TaxonomyTag[]>([]);

  const [maxNewPerRun, setMaxNewPerRun] = useState('50');
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestResult, setIngestResult] = useState<IngestSummary | null>(null);

  const [isBackfilling, setIsBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<BackfillSummary | null>(null);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const data = await fetchSources(controller.signal);
        setSources(data.sources);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load feed sources');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingSources(false);
        }
      }
    })();

    return () => controller.abort();
  }, []);

  const toggleNewTag = (tag: TaxonomyTag) => {
    setNewTags((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((t) => t !== tag);
      }
      if (prev.length >= MAX_TAGS_PER_ARTICLE) {
        return prev;
      }
      return [...prev, tag];
    });
  };

  const handleAddSource = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedName = newName.trim();
    const trimmedUrl = newUrl.trim();

    if (!trimmedName) {
      setError('Feed name is required.');
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError('Feed URL must start with http:// or https://.');
      return;
    }
    if (sources.some((s) => s.url.trim().toLowerCase() === trimmedUrl.toLowerCase())) {
      setError('A feed with this URL is already configured.');
      return;
    }

    const added: FeedSource =
      newTags.length > 0
        ? { name: trimmedName, url: trimmedUrl, tags: newTags }
        : { name: trimmedName, url: trimmedUrl };

    const nextSources = [...sources, added];
    setIsSaving(true);
    try {
      const saved = await saveSources(nextSources);
      setSources(saved.sources);
      setNewName('');
      setNewUrl('');
      setNewTags([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save feed source');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSource = async (urlToRemove: string) => {
    setError(null);
    const nextSources = sources.filter((s) => s.url !== urlToRemove);
    setIsSaving(true);
    try {
      const saved = await saveSources(nextSources);
      setSources(saved.sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove feed source');
    } finally {
      setIsSaving(false);
    }
  };

  const handleIngest = async () => {
    setIsIngesting(true);
    setError(null);
    setIngestResult(null);

    const parsedLimit = Number.parseInt(maxNewPerRun, 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined;

    try {
      const result = await triggerIngest(limit);
      setIngestResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ingestion failed');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleBackfill = async () => {
    setIsBackfilling(true);
    setError(null);
    setBackfillResult(null);

    try {
      const result = await triggerBackfill();
      setBackfillResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backfill failed');
    } finally {
      setIsBackfilling(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-900">
      <TopBar />

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900">Admin</h1>
            <p className="text-sm text-zinc-500">
              Manage RSS/Atom feeds and run ingestion or pool rebuilds.
            </p>
          </div>
          <Link
            to="/"
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50"
          >
            Back to Discover
          </Link>
        </div>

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

        {/* Ingestion & Maintenance */}
        <section className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-semibold text-zinc-900">Ingestion &amp; Pools</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Fetch new items from configured feeds or re-derive tags and rebuild KV pools from saved
            excerpts.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="max-new-input" className="text-xs font-medium text-zinc-600">
                Max new
              </label>
              <input
                id="max-new-input"
                type="number"
                min={1}
                max={200}
                value={maxNewPerRun}
                onChange={(e) => setMaxNewPerRun(e.target.value)}
                className="w-20 rounded-lg border border-zinc-200 bg-stone-50 px-2.5 py-1.5 text-sm text-zinc-900 focus:border-zinc-400 focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleIngest()}
              disabled={isIngesting || isBackfilling}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
            >
              <Download className={`h-4 w-4 ${isIngesting ? 'animate-pulse' : ''}`} />
              <span>{isIngesting ? 'Ingesting…' : 'Run Ingest'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleBackfill()}
              disabled={isIngesting || isBackfilling}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isBackfilling ? 'animate-spin' : ''}`} />
              <span>{isBackfilling ? 'Rebuilding…' : 'Re-tag & Rebuild Pools'}</span>
            </button>
          </div>

          {ingestResult && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900">
              <p className="font-medium">
                Ingest complete: {ingestResult.newArticlesAdded} added,{' '}
                {ingestResult.skippedExisting} existing skipped ({ingestResult.itemsDiscovered}{' '}
                items across {ingestResult.sourcesProcessed} feeds).
              </p>
              {ingestResult.errors.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-rose-800">
                  {ingestResult.errors.map((err, idx) => (
                    <li key={idx}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {backfillResult && (
            <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800">
              <p className="font-medium">
                Backfill complete: scanned {backfillResult.scanned}, updated{' '}
                {backfillResult.updated}, pools rebuilt.
              </p>
            </div>
          )}
        </section>

        {/* Add Feed Form */}
        <section className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-semibold text-zinc-900">Add RSS / Atom Feed</h2>
          <form onSubmit={(e) => void handleAddSource(e)} className="mt-3 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="feed-name" className="mb-1 block text-xs font-medium text-zinc-600">
                  Display Name
                </label>
                <input
                  id="feed-name"
                  type="text"
                  placeholder="e.g. Julia Evans"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  disabled={isSaving}
                  className="w-full rounded-lg border border-zinc-200 bg-stone-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="feed-url" className="mb-1 block text-xs font-medium text-zinc-600">
                  Feed URL
                </label>
                <input
                  id="feed-url"
                  type="url"
                  placeholder="https://example.com/feed.xml"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  disabled={isSaving}
                  className="w-full rounded-lg border border-zinc-200 bg-stone-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-zinc-600">
                Fallback Tags <span className="font-normal text-zinc-400">(optional, up to 3)</span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {FIXED_TAXONOMY.map((tag) => {
                  const selected = newTags.includes(tag);
                  const maxedOut = !selected && newTags.length >= MAX_TAGS_PER_ARTICLE;
                  return (
                    <button
                      key={tag}
                      type="button"
                      disabled={isSaving || maxedOut}
                      onClick={() => toggleNewTag(tag)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        selected
                          ? 'bg-zinc-900 text-white'
                          : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 disabled:opacity-40'
                      }`}
                    >
                      {TAXONOMY_LABELS[tag]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>{isSaving ? 'Saving…' : 'Add Feed'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Configured Feeds List */}
        <section className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-2xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Configured Feeds</h2>
            <span className="font-mono text-xs text-zinc-400">{sources.length} feeds</span>
          </div>

          {isLoadingSources ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-14 animate-pulse rounded-lg bg-zinc-100" />
              ))}
            </div>
          ) : sources.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 py-10 text-center">
              <Rss className="mb-2 h-5 w-5 text-zinc-400" />
              <p className="text-sm text-zinc-500">No feeds configured yet.</p>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {sources.map((source) => (
                <li
                  key={source.url}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-zinc-900">{source.name}</span>
                      {source.tags?.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-600"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 truncate font-mono text-xs text-zinc-500 hover:text-zinc-800 hover:underline"
                    >
                      <span className="truncate">{source.url}</span>
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleRemoveSource(source.url)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    title={`Remove ${source.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
