export interface Env {
  SIFT_KV: KVNamespace;
  ASSETS?: Fetcher;
  COOLDOWN_TTL_SECONDS?: string;
  INGEST_MAX_NEW_PER_RUN?: string;
}

export const DEFAULT_COOLDOWN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days = 604800s
export const DEFAULT_INGEST_MAX_NEW_PER_RUN = 50;
