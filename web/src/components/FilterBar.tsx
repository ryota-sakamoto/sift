import { FIXED_TAXONOMY, TAXONOMY_LABELS, type TaxonomyTag } from '@shared/taxonomy';
import type { EraFilter, LengthFilter, RandomQueryFilters } from '@shared/types';
import { RefreshCw, Sparkles } from 'lucide-react';

interface FilterBarProps {
  filters: RandomQueryFilters;
  onChange: (next: RandomQueryFilters) => void;
  onReroll: () => void;
  onLucky: () => void;
  isLoading?: boolean;
  isLuckyLoading?: boolean;
  disabled?: boolean;
}

const LENGTH_OPTIONS: Array<{ value: LengthFilter; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'quick', label: '< 5m' },
  { value: 'medium', label: '5–15m' },
  { value: 'deep', label: '> 15m' },
];

const ERA_OPTIONS: Array<{ value: EraFilter; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'recent', label: 'Recent' },
  { value: 'classic', label: 'Classic' },
];

const COUNT_OPTIONS = [3, 4, 5] as const;

export function FilterBar({
  filters,
  onChange,
  onReroll,
  onLucky,
  isLoading = false,
  isLuckyLoading = false,
  disabled = false,
}: FilterBarProps) {
  const selectTag = (tag: TaxonomyTag | null) => {
    if (filters.tag === tag) return;
    onChange({ ...filters, tag });
  };

  return (
    <section
      aria-label="Article filters"
      className="space-y-3 rounded-xl border border-zinc-200/80 bg-white/80 p-3.5 shadow-2xs"
    >
      {/* Tag Chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
          Topic
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => selectTag(null)}
          className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
            filters.tag === null
              ? 'bg-zinc-900 text-white'
              : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 hover:text-zinc-900'
          }`}
        >
          All
        </button>
        {FIXED_TAXONOMY.map((tag) => {
          const active = filters.tag === tag;
          return (
            <button
              key={tag}
              type="button"
              disabled={disabled}
              onClick={() => selectTag(active ? null : tag)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                active
                  ? 'bg-zinc-900 text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80 hover:text-zinc-900'
              }`}
            >
              {TAXONOMY_LABELS[tag]}
            </button>
          );
        })}
      </div>

      {/* Length, Era, Card Count, and Roll Actions */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 border-t border-zinc-100 pt-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
            Length
          </span>
          <div className="inline-flex rounded-lg bg-zinc-100 p-0.5">
            {LENGTH_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...filters, length: opt.value })}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  filters.length === opt.value
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
            Era
          </span>
          <div className="inline-flex rounded-lg bg-zinc-100 p-0.5">
            {ERA_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...filters, era: opt.value })}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  filters.era === opt.value
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
            Cards
          </span>
          <div className="inline-flex rounded-lg bg-zinc-100 p-0.5">
            {COUNT_OPTIONS.map((n) => (
              <button
                key={n}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...filters, count: n })}
                className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                  filters.count === n
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 lg:ml-auto">
          <button
            type="button"
            onClick={onLucky}
            disabled={isLuckyLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.98] disabled:opacity-60"
            title="Open 1 random article in a new tab"
          >
            <Sparkles
              className={`h-3.5 w-3.5 text-amber-600 ${isLuckyLoading ? 'animate-pulse' : ''}`}
              strokeWidth={2}
            />
            <span>I&apos;m Feeling Lucky</span>
          </button>

          <button
            type="button"
            onClick={onReroll}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-60"
            title="Reroll articles (Shortcut: R)"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              strokeWidth={2}
            />
            <span>Reroll</span>
            <kbd className="hidden rounded border border-zinc-700 bg-zinc-800 px-1 py-0.5 font-mono text-[10px] leading-none font-normal text-zinc-300 sm:inline-block">
              r
            </kbd>
          </button>
        </div>
      </div>
    </section>
  );
}
