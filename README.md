# Sift

Personal technical article randomizer on Cloudflare Workers, KV, and React.

## Run Locally

```bash
npm install
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and set `ADMIN_SECRET` (and `LLM_PROVIDER=openai-compatible` + `OPENAI_API_KEY` if you want to test ingestion locally without remote Workers AI).

Start both the Worker API (`http://127.0.0.1:8787`) and Vite frontend (`http://localhost:5173`, proxying `/api` -> `8787`):

```bash
npm run dev
```

Or run them separately:

```bash
npm run dev:worker  # Worker API only
npm run dev:web     # Vite frontend only
```

Trigger an initial local ingestion to populate KV:

```bash
curl -X POST http://127.0.0.1:8787/api/admin/ingest \
  -H "Authorization: Bearer dev-secret-change-me"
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
2. Set the admin bearer token secret:
   ```bash
   npx wrangler secret put ADMIN_SECRET
   ```
3. Optional — use an OpenAI-compatible API instead of Workers AI:
   Set `LLM_PROVIDER = "openai-compatible"` (and `OPENAI_BASE_URL` / `OPENAI_MODEL`) in `wrangler.toml`, then run:
   ```bash
   npx wrangler secret put OPENAI_API_KEY
   ```
4. Deploy:
   ```bash
   npm run deploy
   ```

## Manage Feeds & Ingestion

Replace `BASE_URL` with `http://127.0.0.1:8787` (local) or your deployed `https://<worker>.workers.dev` URL.

**Update RSS/Atom feeds:**

```bash
curl -X PUT "$BASE_URL/api/admin/sources" \
  -H "Authorization: Bearer $ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{
    "sources": [
      { "name": "Cloudflare Blog", "url": "https://blog.cloudflare.com/rss/" },
      { "name": "Julia Evans", "url": "https://jvns.ca/atom.xml" }
    ]
  }'
```

**Trigger ingestion manually:**

```bash
curl -X POST "$BASE_URL/api/admin/ingest" \
  -H "Authorization: Bearer $ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{ "maxNewPerRun": 25 }'
```

**Re-classify articles / rebuild pools:**

```bash
curl -X POST "$BASE_URL/api/admin/backfill" \
  -H "Authorization: Bearer $ADMIN_SECRET" \
  -H "Content-Type: application/json" \
  -d '{ "force": false, "limit": 50 }'
```
