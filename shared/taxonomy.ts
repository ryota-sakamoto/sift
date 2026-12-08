export const FIXED_TAXONOMY = [
  'linux',
  'distributed-systems',
  'database',
  'networking',
  'compilers',
  'security',
  'performance',
  'architecture',
  'devops',
  'ai-systems',
] as const;

export type TaxonomyTag = (typeof FIXED_TAXONOMY)[number];

export const TAXONOMY_LABELS: Record<TaxonomyTag, string> = {
  linux: 'Linux & OS',
  'distributed-systems': 'Distributed Systems',
  database: 'Databases',
  networking: 'Networking',
  compilers: 'Compilers & PL',
  security: 'Security',
  performance: 'Performance',
  architecture: 'Architecture',
  devops: 'DevOps & Infra',
  'ai-systems': 'AI Systems',
};

export const ARTICLE_TYPES = [
  'deep-dive',
  'postmortem',
  'tutorial',
  'opinion',
  'news',
  'pr-event',
] as const;

export type ArticleType = (typeof ARTICLE_TYPES)[number];

export const ARTICLE_TYPE_LABELS: Record<ArticleType, string> = {
  'deep-dive': 'Deep Dive',
  postmortem: 'Postmortem',
  tutorial: 'Tutorial',
  opinion: 'Opinion',
  news: 'News',
  'pr-event': 'PR / Event',
};

export const ARTICLE_STATUSES = ['unread', 'done', 'bookmarked', 'muted'] as const;

export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const CURRENT_CLASSIFIER_VERSION = 1;

export const EXCLUDED_POOL_ARTICLE_TYPES: ReadonlySet<ArticleType> = new Set(['news', 'pr-event']);

export const MIN_EVERGREEN_SCORE_FOR_POOL = 3;

export const MAX_TAGS_PER_ARTICLE = 3;

export function isTaxonomyTag(value: string): value is TaxonomyTag {
  return (FIXED_TAXONOMY as readonly string[]).includes(value);
}

export function isArticleType(value: string): value is ArticleType {
  return (ARTICLE_TYPES as readonly string[]).includes(value);
}

export function isArticleStatus(value: string): value is ArticleStatus {
  return (ARTICLE_STATUSES as readonly string[]).includes(value);
}
