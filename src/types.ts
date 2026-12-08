import type { Fetcher, KVNamespace } from '@cloudflare/workers-types';

export interface Env {
  SIFT_KV: KVNamespace;
  ASSETS?: Fetcher;
  INGEST_MAX_NEW_PER_RUN?: string;
}

export const DEFAULT_INGEST_MAX_NEW_PER_RUN = 50;
