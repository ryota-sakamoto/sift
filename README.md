# Sift

Minimalist personal technical article randomizer running on a single **Cloudflare Worker** with **Cloudflare KV** and **React**.

Instead of an endless unread queue, Sift deals a distraction-free hand of **3 random technical articles** at a time—with deterministic RSS/Atom ingestion and keyword/category tagging (no SQL database, no LLM API keys).

## Features

- **Distraction-free Discovery (`/`)** — Draws 3 unread articles at a time (preferring distinct sources), with keyboard reroll (`r`), **I'm Feeling Lucky**, one-click **Done / Undo**, and `System` / `Light` / `Dark` theme switching.
- **Instant Filters** — Filter by **Topic** (10 fixed categories), **Length** (`quick` `< 5m`, `medium` `5–15m`, `deep` `> 15m`), and **Era** (`recent` `≤ 1 year`, `classic` `≥ 3 years`), synced directly to the URL query string.
- **Deterministic Ingestion & Tagging** — Parses RSS 2.0, RDF, and Atom feeds using Web Standard APIs, fetches full `<article>`/`<main>` HTML text when a feed only provides a short teaser, deduplicates by canonicalized URL hash, and assigns up to 3 tags deterministically.
- **Feed Admin (`/admin`)** — Live feed validation with automatic HTML `<link rel="alternate">` feed discovery, inline editing of display names and fallback tags, manual ingestion, and full pool/tag backfills.

## Architecture & KV Data Model

Sift deploys as a single Worker serving both the Hono API (`/api/*`, `run_worker_first = ["/api/*"]`) and the Vite-built SPA (`dist/web`) via Cloudflare Workers Static Assets, plus a scheduled Cron Trigger (`0 */6 * * *`) for background ingestion.

All state lives in a single Cloudflare KV namespace (`SIFT_KV`):

| Key              | Value                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `article:{id}`   | Full `Article` JSON (`id` is a 16-char SHA-256 hex digest of the canonical URL), including ~2,000 chars of `rawExcerpt` preserved for future re-tagging/backfills |
| `pool:default`   | JSON array of unread article IDs                                                                                                                                  |
| `pool:tag:{tag}` | JSON array of unread article IDs matching `{tag}`                                                                                                                 |
| `sources:config` | JSON array of `{ name, url, tags? }` RSS/Atom feed configs                                                                                                        |

### Fixed Topic Taxonomy

Articles and feed fallback `tags` use up to 3 tags from:

`linux` · `distributed-systems` · `database` · `networking` · `compilers` · `security` · `performance` · `architecture` · `devops` · `ai-systems`

## Run Locally

```bash
npm install
npm run dev
```

This starts both the Worker API (`http://0.0.0.0:8787`) and Vite frontend (`http://0.0.0.0:5173`, proxying `/api` -> `8787`).

Or run them separately:

```bash
npm run dev:worker  # Worker API only
npm run dev:web     # Vite frontend only
```

Open `http://localhost:5173` (or your LAN/Tailscale hostname on port `5173`):

- `/admin` — Add your RSS/Atom feeds (validated live) and click **Run Ingest**
- `/` — Discover (press `r` to reroll)

## Scripts

```bash
npm run dev         # Start Worker API and Vite frontend together
npm run dev:worker  # Start Cloudflare Worker locally via Wrangler
npm run dev:web     # Start Vite dev server
npm run fmt         # Format code with oxfmt
npm run fmt:check   # Verify formatting with oxfmt
npm run lint        # Lint code with oxlint (--deny-warnings)
npm run typecheck   # Typecheck Worker and Web TypeScript configs
npm test            # Run Vitest unit & component test suite
npm run check       # Run fmt:check, lint, typecheck, and test
npm run build       # Build frontend assets (dist/web) and run typecheck
npm run deploy      # Build frontend and deploy Worker to Cloudflare
```

## Deploy to Cloudflare

1. Create the KV namespace and put its ID in `wrangler.toml`:
   ```bash
   npx wrangler login
   npx wrangler kv namespace create SIFT_KV
   ```
2. Adjust optional settings in `wrangler.toml`:
   - `INGEST_MAX_NEW_PER_RUN` (default `"50"`) controls how many new articles are added per scheduled or manual ingestion run.
   - `crons = ["0 */6 * * *"]` controls the scheduled ingestion frequency.
3. Protect with **Cloudflare Access** (Zero Trust):
   - Attach a custom domain in `wrangler.toml` and set `workers_dev = false` so the Worker cannot be accessed directly bypassing Access.
   - Create a Cloudflare Access application covering your domain (or `/api/admin/*`). For `curl` / scripted calls, add a Service Auth policy with a Service Token (`CF-Access-Client-Id` / `CF-Access-Client-Secret`).
4. Deploy:
   ```bash
   npm run deploy
   ```

## API Reference

| Method & Path                      | Description                                                                            |
| ---------------------------------- | -------------------------------------------------------------------------------------- |
| `GET /api/health`                  | Health check and active `FIXED_TAXONOMY` list                                          |
| `GET /api/random`                  | Draw random unread articles (`count=1..5`, `tag`, `length`, `era`, `exclude=id1,id2`)  |
| `POST /api/articles/:id/status`    | Update article status (`{ "status": "done" \| "unread" }`) and sync KV pools           |
| `GET /api/admin/sources`           | List configured feeds and per-source stored article counts                             |
| `POST /api/admin/sources/validate` | Live-validate a feed URL (`{ "url" }`), discovering alternate feed links on HTML pages |
| `POST /api/admin/sources`          | Validate and add a feed (`{ "url", "name"?, "tags"? }`)                                |
| `PUT /api/admin/sources`           | Replace the full feed list (`{ "sources": [...] }` or `[...]`)                         |
| `POST /api/admin/ingest`           | Fetch feeds and ingest new articles (`{ "maxNewPerRun"?: number }`)                    |
| `POST /api/admin/backfill`         | Re-derive tags & summaries from stored `rawExcerpt` and rebuild all KV pools           |

### CLI Examples

Replace `BASE_URL` with `http://127.0.0.1:8787` (local) or your deployed domain. When calling a Cloudflare Access-protected domain from `curl`, pass `-H "CF-Access-Client-Id: $CF_CLIENT_ID" -H "CF-Access-Client-Secret: $CF_CLIENT_SECRET"`.

**Add a single RSS/Atom feed (validated before saving):**

```bash
curl -X POST "$BASE_URL/api/admin/sources" \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com/feed.xml", "tags": ["networking"] }'
```

**Replace the full feed list:**

```bash
curl -X PUT "$BASE_URL/api/admin/sources" \
  -H "Content-Type: application/json" \
  -d '{
    "sources": [
      { "name": "Example Engineering", "url": "https://example.com/feed.xml", "tags": ["networking"] }
    ]
  }'
```

**Trigger ingestion manually:**

```bash
curl -X POST "$BASE_URL/api/admin/ingest" \
  -H "Content-Type: application/json" \
  -d '{ "maxNewPerRun": 50 }'
```

**Re-tag articles & rebuild KV pools:**

```bash
curl -X POST "$BASE_URL/api/admin/backfill"
```
