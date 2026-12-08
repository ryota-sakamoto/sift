# AGENTS.md

Guidelines for coding agents working in this repository (`sift`).

## Project Overview

Minimalist personal technical article randomizer deployed as a single Cloudflare Worker serving both a Hono API (`/api/*`) and a React + Radix Themes SPA (`dist/web` via Cloudflare Workers Static Assets). Storage is **Cloudflare KV only** (no SQL / D1) with deterministic RSS ingestion and tagging (no LLM dependency).

## Repository Layout

- `shared/` — Types, Zod request schemas/transforms (`shared/schemas.ts`), and fixed tag/filter taxonomy (`shared/taxonomy.ts`) shared by Worker and frontend (`@shared/*` alias).
- `src/` — Cloudflare Worker backend (Hono routes, KV store, RSS/Atom parser, HTML text cleaner, deterministic keyword/category tagger, ingestion/backfill pipelines, cron handler) and colocated `*.test.ts` Vitest tests (`src/test-utils/mock-kv.ts` for the in-memory `KVNamespace` mock).
- `web/` — React 19 + TypeScript + Vite + React Router + SWR + Hono RPC client (`hc<ApiAppType>`) + Radix Themes (`@radix-ui/themes`) frontend (colocate frontend tests as `*.test.ts` / `*.test.tsx`).

## Commands

```bash
npm run dev         # Run Worker API (8787) and Vite frontend (5173) together on 0.0.0.0
npm run dev:worker  # Run Cloudflare Worker only (wrangler dev)
npm run dev:web     # Run Vite frontend only
npm run fmt         # Format with oxfmt
npm run fmt:check   # Verify formatting with oxfmt
npm run lint        # Lint with oxlint (--deny-warnings)
npm run typecheck   # Typecheck both Worker (tsconfig.worker.json) and Web (tsconfig.web.json)
npm test            # Run Vitest suite
npm run check       # Run fmt:check + lint + typecheck + test
npm run build       # Build frontend assets (dist/web) + typecheck
```

Always run `npm run fmt && npm run check` before finishing changes.

## Key Invariants & Constraints

### Cloudflare Workers Runtime (`src/`, `shared/`)

- Keep `src/` and `shared/` strictly compatible with the Cloudflare Workers runtime (Web Standard APIs like `fetch`, `URL`, `crypto.subtle`; no Node-only APIs).
- Keep `wrangler.toml` `run_worker_first = ["/api/*"]` so API requests are never intercepted by SPA fallback assets.
- Auth is handled at the edge via **Cloudflare Access** (no in-app bearer secret or auth middleware in `/api/admin/*`).

### KV Data Model (No SQL)

- `article:{id}` — Full `Article` JSON (`id` is a 16-char SHA-256 hex hash of the canonicalized URL). Always preserve `rawExcerpt` (~2,000 chars) for future re-tagging/backfills.
- `pool:default` — Eligible article IDs (`status === "unread"`).
- `pool:tag:{tag}` — Eligible article IDs per tag in `FIXED_TAXONOMY`.
- `sources:config` — JSON array of `{ name, url, tags? }` RSS/Atom feeds.
- Any mutation to an article's `status` or `tags` must keep `pool:default` and `pool:tag:{tag}` in sync (via `SiftKvStore.syncArticlePools`—which accepts a single `Article` or an `Article[]` batch so ingestion writes each pool key at most once—or `rebuildAllPools`).

### Tagging & Taxonomy

- Tags must always come strictly from `FIXED_TAXONOMY` in `shared/taxonomy.ts` (max 3 per feed or article, sanitized via `normalizeTaxonomyTags`).
- Feed-level `tags` on `FeedSource` are auto-derived from the feed title and sample items via the pluggable async-capable `FeedTagger` (`deriveFeedTags` / `resolveFeedTags` in `src/tagger.ts`) on feed add, ingestion, and backfill whenever `tags` are omitted, while preserving manual overrides from Admin.
- `deriveTags` in `src/tagger.ts` scores per-article RSS `<category>` labels and title/excerpt keywords first, then fills remaining slots (up to 3) or falls back using the feed's `tags`.
- `summaryOneLiner` is extracted cleanly from the first 1–2 sentences of the article excerpt (`extractSummarySnippet` in `src/text.ts`).

### Frontend UX Rules (`web/`)

- Keep the Discover UI distraction-free: **no pagination, no infinite scroll, no unread count badges**.
- Main grid displays 3 cards at a time; changing any filter (`Topic`, `Length`, `Era`) triggers an immediate reroll and updates the URL query string.
- Keyboard shortcut `r` triggers Reroll in Discover view (ignored when typing in inputs or with modifier keys).
- Prefer avoiding duplicate `sourceName` in a single random batch when possible.

## Code Style & Tooling

- Formatter: **oxfmt** (`.oxfmtrc.json`).
- Linter: **oxlint** (`.oxlintrc.json`, `--deny-warnings`). Note that React Compiler rules (`react/refs`, `react/set-state-in-effect`, `react/memo-dependencies`) and `unicorn/no-array-sort` (`toSorted()`) are enforced.
- Do not bypass lint or type checks; fix underlying issues cleanly.
