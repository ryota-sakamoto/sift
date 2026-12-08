# Sift

Personal technical article randomizer on Cloudflare Workers, KV, and React.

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
- `/bookmarks` — Saved bookmarks

Or add a feed and trigger ingestion via `curl`:

```bash
curl -X POST http://127.0.0.1:8787/api/admin/sources \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com/feed.xml", "tags": ["linux"] }'

curl -X POST http://127.0.0.1:8787/api/admin/ingest \
  -H "Content-Type: application/json" \
  -d '{ "maxNewPerRun": 25 }'
```

## Scripts

```bash
npm run dev         # Start Worker API and Vite frontend together
npm run dev:worker  # Start Cloudflare Worker locally via Wrangler
npm run dev:web     # Start Vite dev server
npm run fmt         # Format code with oxfmt
npm run lint        # Lint code with oxlint
npm run check       # Run fmt:check, lint, typecheck, and vitest
npm run build       # Build frontend assets and run typecheck
npm run deploy      # Build frontend and deploy to Cloudflare
```

## Deploy to Cloudflare

1. Create the KV namespace and put its ID in `wrangler.toml`:
   ```bash
   npx wrangler login
   npx wrangler kv namespace create SIFT_KV
   ```
2. Protect with **Cloudflare Access** (Zero Trust):
   - Attach a custom domain in `wrangler.toml` and set `workers_dev = false` so the Worker can't be accessed directly bypassing Access.
   - Create a Cloudflare Access application covering your domain (or `/api/admin/*`). For `curl` / scripted calls, add a Service Auth policy with a Service Token (`CF-Access-Client-Id` / `CF-Access-Client-Secret`).
3. Deploy:
   ```bash
   npm run deploy
   ```

## Manage Feeds & Ingestion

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
