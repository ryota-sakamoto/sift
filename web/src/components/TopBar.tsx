import { Bookmark, Dices, RefreshCw, Settings2, Sparkles } from 'lucide-react';
import { Link, useLocation } from 'react-router';

interface TopBarProps {
  onReroll?: () => void;
  onLucky?: () => void;
  isLoading?: boolean;
  isLuckyLoading?: boolean;
}

export function TopBar({
  onReroll,
  onLucky,
  isLoading = false,
  isLuckyLoading = false,
}: TopBarProps) {
  const { pathname } = useLocation();
  const isDiscover = pathname === '/';
  const isBookmarks = pathname === '/bookmarks';
  const isAdmin = pathname === '/admin';

  return (
    <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-stone-50/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <Link to="/" className="group flex items-center gap-2.5 text-left focus:outline-none">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-stone-50 transition-transform group-hover:scale-105">
            <Dices className="h-4 w-4" strokeWidth={2} />
          </span>
          <div className="flex flex-col">
            <span className="text-base font-semibold tracking-tight text-zinc-900">Sift</span>
            <span className="hidden text-[11px] leading-none text-zinc-500 sm:inline">
              Curated technical randomizer
            </span>
          </div>
        </Link>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-2">
          {isDiscover && onReroll && (
            <button
              type="button"
              onClick={onReroll}
              disabled={isLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-60"
              title="Reroll articles (Shortcut: R)"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} strokeWidth={2} />
              <span>Reroll</span>
              <kbd className="hidden rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-normal text-zinc-300 sm:inline-block">
                r
              </kbd>
            </button>
          )}

          {isDiscover && onLucky && (
            <button
              type="button"
              onClick={onLucky}
              disabled={isLuckyLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 shadow-2xs transition hover:border-zinc-400 hover:bg-zinc-50 active:scale-[0.98] disabled:opacity-60"
              title="Open 1 random article in a new tab"
            >
              <Sparkles
                className={`h-4 w-4 text-amber-600 ${isLuckyLoading ? 'animate-pulse' : ''}`}
                strokeWidth={2}
              />
              <span className="hidden sm:inline">I&apos;m Feeling Lucky</span>
              <span className="sm:hidden">Lucky</span>
            </button>
          )}

          <Link
            to="/bookmarks"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition active:scale-[0.98] ${
              isBookmarks
                ? 'border-zinc-900 bg-zinc-900 text-white'
                : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'
            }`}
          >
            <Bookmark
              className="h-4 w-4"
              strokeWidth={2}
              fill={isBookmarks ? 'currentColor' : 'none'}
            />
            <span>Bookmarks</span>
          </Link>

          <Link
            to="/admin"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition active:scale-[0.98] ${
              isAdmin
                ? 'border-zinc-900 bg-zinc-900 text-white'
                : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'
            }`}
          >
            <Settings2 className="h-4 w-4" strokeWidth={2} />
            <span className="hidden sm:inline">Admin</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
