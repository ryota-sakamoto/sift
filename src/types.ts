import type { FeedSource } from '../shared/types';

export interface Env {
  SIFT_KV: KVNamespace;
  ASSETS?: Fetcher;
  COOLDOWN_TTL_SECONDS?: string;
  INGEST_MAX_NEW_PER_RUN?: string;
}

export const DEFAULT_COOLDOWN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days = 604800s
export const DEFAULT_INGEST_MAX_NEW_PER_RUN = 50;

export const DEFAULT_FEED_SOURCES: FeedSource[] = [
  {
    name: 'Cloudflare Blog',
    url: 'https://blog.cloudflare.com/rss/',
    tags: ['networking', 'security'],
  },
  { name: 'Julia Evans', url: 'https://jvns.ca/atom.xml', tags: ['linux', 'networking'] },
  { name: 'Dan Luu', url: 'https://danluu.com/atom.xml', tags: ['performance', 'architecture'] },
  {
    name: 'Rachel by the Bay',
    url: 'https://rachelbythebay.com/w/atom.xml',
    tags: ['linux', 'architecture'],
  },
  { name: 'Tailscale Blog', url: 'https://tailscale.com/blog/index.xml', tags: ['networking'] },
  {
    name: 'Stripe Engineering',
    url: 'https://stripe.com/blog/feed.rss',
    tags: ['architecture', 'distributed-systems'],
  },
  {
    name: 'Oxide Blog',
    url: 'https://oxide.computer/blog/rss.xml',
    tags: ['linux', 'architecture'],
  },
  {
    name: 'Martin Kleppmann',
    url: 'https://martin.kleppmann.com/feed.xml',
    tags: ['distributed-systems', 'database'],
  },
];
