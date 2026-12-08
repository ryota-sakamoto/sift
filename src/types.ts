import type { FeedSource } from '../shared/types';

export interface Env {
  SIFT_KV: KVNamespace;
  AI?: Ai;
  ASSETS?: Fetcher;
  ADMIN_SECRET?: string;
  LLM_PROVIDER?: string; // "workers-ai" | "openai-compatible"
  WORKERS_AI_MODEL?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  OPENAI_MODEL?: string;
  COOLDOWN_TTL_SECONDS?: string;
  INGEST_MAX_NEW_PER_RUN?: string;
}

export const DEFAULT_COOLDOWN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days = 604800s
export const DEFAULT_INGEST_MAX_NEW_PER_RUN = 25;
export const DEFAULT_WORKERS_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

export const DEFAULT_FEED_SOURCES: FeedSource[] = [
  { name: 'Cloudflare Blog', url: 'https://blog.cloudflare.com/rss/' },
  { name: 'Julia Evans', url: 'https://jvns.ca/atom.xml' },
  { name: 'Dan Luu', url: 'https://danluu.com/atom.xml' },
  { name: 'Rachel by the Bay', url: 'https://rachelbythebay.com/w/atom.xml' },
  { name: 'Tailscale Blog', url: 'https://tailscale.com/blog/index.xml' },
  { name: 'Stripe Engineering', url: 'https://stripe.com/blog/feed.rss' },
  { name: 'Oxide Blog', url: 'https://oxide.computer/blog/rss.xml' },
  { name: 'Martin Kleppmann', url: 'https://martin.kleppmann.com/feed.xml' },
];
