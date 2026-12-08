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

export const ARTICLE_STATUSES = ['unread', 'done'] as const;

export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const LENGTH_FILTERS = ['any', 'quick', 'medium', 'deep'] as const;

export type LengthFilter = (typeof LENGTH_FILTERS)[number];

export const ERA_FILTERS = ['any', 'recent', 'classic'] as const;

export type EraFilter = (typeof ERA_FILTERS)[number];

export const MAX_TAGS_PER_ARTICLE = 3;

export function isTaxonomyTag(value: string): value is TaxonomyTag {
  return (FIXED_TAXONOMY as readonly string[]).includes(value);
}

export function isArticleStatus(value: string): value is ArticleStatus {
  return (ARTICLE_STATUSES as readonly string[]).includes(value);
}

export function isLengthFilter(value: string): value is LengthFilter {
  return (LENGTH_FILTERS as readonly string[]).includes(value);
}

export function isEraFilter(value: string): value is EraFilter {
  return (ERA_FILTERS as readonly string[]).includes(value);
}

/**
 * Normalizes, deduplicates, and caps raw tag strings strictly to FIXED_TAXONOMY (max 3).
 */
export function normalizeTaxonomyTags(rawTags: readonly string[] | undefined): TaxonomyTag[] {
  if (!rawTags) return [];
  const result: TaxonomyTag[] = [];
  for (const raw of rawTags) {
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, '-');
    if (isTaxonomyTag(normalized) && !result.includes(normalized)) {
      result.push(normalized);
      if (result.length >= MAX_TAGS_PER_ARTICLE) break;
    }
  }
  return result;
}
