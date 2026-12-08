import { Hono } from 'hono';
import { runIngestion } from './ingest';
import { createApiRouter, type ApiRouteOverrides } from './routes/api';
import type { Env } from './types';

export function createApp(overrides: ApiRouteOverrides = {}) {
  const app = new Hono<{ Bindings: Env }>();

  app.route('/api', createApiRouter(overrides));

  // Any unmatched /api/* route returns clean JSON 404
  app.all('/api/*', (c) => c.json({ error: 'API route not found' }, 404));

  // Fallback to Cloudflare Workers Static Assets for frontend routes
  app.all('*', async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text('Sift API Worker is running. Build static assets with `npm run build:web`.', 200);
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      runIngestion(env).then((summary) => {
        console.log('Scheduled ingestion completed:', JSON.stringify(summary));
      }),
    );
  },
};
