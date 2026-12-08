import type { ArticleStatus, ArticleType, TaxonomyTag } from './taxonomy';

export interface Article {
  id: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAt: string; // ISO 8601 string
  rawExcerpt: string; // First ~2,000 chars of clean text for future tag backfills
  readingTimeMin: number;
  summaryOneLiner: string;
  articleType: ArticleType;
  evergreenScore: number; // 1..5
  tags: TaxonomyTag[]; // Up to 3 tags from FIXED_TAXONOMY
  classifierVersion: number;
  status: ArticleStatus;
}

export interface FeedSource {
  name: string;
  url: string;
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
  reclassified: number;
  errors: string[];
}

export interface BackfillSummary {
  scanned: number;
  reclassified: number;
  poolsRebuilt: boolean;
  errors: string[];
}
