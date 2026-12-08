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

export const ARTICLE_STATUSES = ['unread', 'done', 'bookmarked', 'muted'] as const;

export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const MAX_TAGS_PER_ARTICLE = 3;

export function isTaxonomyTag(value: string): value is TaxonomyTag {
  return (FIXED_TAXONOMY as readonly string[]).includes(value);
}

export function isArticleStatus(value: string): value is ArticleStatus {
  return (ARTICLE_STATUSES as readonly string[]).includes(value);
}
