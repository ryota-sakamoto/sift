import type { ArticleStatus, TaxonomyTag } from './taxonomy';

export interface Article {
  id: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAt: string; // ISO 8601 string
  rawExcerpt: string; // First ~2,000 chars of clean text for future re-tagging/backfills
  readingTimeMin: number;
  summaryOneLiner: string;
  tags: TaxonomyTag[]; // Up to 3 tags from FIXED_TAXONOMY
  status: ArticleStatus;
}

export interface FeedSource {
  name: string;
  url: string;
  tags?: TaxonomyTag[];
}

export type LengthFilter = 'any' | 'quick' | 'medium' | 'deep';
export type EraFilter = 'any' | 'recent' | 'classic';

export interface RandomQueryFilters {
  count: number;
  tag: TaxonomyTag | null;
  length: LengthFilter;
  era: EraFilter;
}

export interface RandomArticlesResponse {
  articles: Article[];
  exhausted: boolean;
}

export interface UpdateStatusResponse {
  article: Article;
}

export interface BookmarksResponse {
  articles: Article[];
}

export interface IngestSummary {
  sourcesProcessed: number;
  itemsDiscovered: number;
  newArticlesAdded: number;
  skippedExisting: number;
  errors: string[];
}

export interface BackfillSummary {
  scanned: number;
  updated: number;
  poolsRebuilt: boolean;
  errors: string[];
}

export interface FeedValidationResult {
  valid: boolean;
  error?: string;
  suggestedUrl?: string;
  feedTitle?: string;
  itemCount?: number;
  sampleTitle?: string;
}

export interface AddSourceResponse {
  source: FeedSource;
  sources: FeedSource[];
  validation: {
    feedTitle?: string;
    itemCount: number;
    sampleTitle?: string;
  };
}

export interface AdminSourcesStats {
  totalFeeds: number;
  totalArticles: number;
  articleCountBySource: Record<string, number>;
}

export interface AdminSourcesResponse {
  sources: FeedSource[];
  stats: AdminSourcesStats;
}
