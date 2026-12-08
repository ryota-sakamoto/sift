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
  { name: 'Tailscale Blog', url: 'https://tailscale.com/blog/index.xml', tags: ['networking'] },
  {
    name: 'Stripe Engineering',
    url: 'https://stripe.com/blog/feed.rss',
    tags: ['architecture', 'distributed-systems'],
  },
  {
    name: 'Martin Kleppmann',
    url: 'https://feeds.feedburner.com/martinkl?format=xml',
    tags: ['distributed-systems', 'database'],
  },
  {
    name: 'Marc Brooker',
    url: 'https://brooker.co.za/blog/rss.xml',
    tags: ['distributed-systems', 'architecture'],
  },
  {
    name: 'Brendan Gregg',
    url: 'https://www.brendangregg.com/blog/rss.xml',
    tags: ['linux', 'performance'],
  },
];
