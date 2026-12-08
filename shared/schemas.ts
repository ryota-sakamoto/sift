import { z } from 'zod';
import {
  ARTICLE_STATUSES,
  ERA_FILTERS,
  FIXED_TAXONOMY,
  LENGTH_FILTERS,
  MAX_TAGS_PER_ARTICLE,
  isEraFilter,
  isLengthFilter,
  isTaxonomyTag,
  type TaxonomyTag,
} from './taxonomy';
import type { FeedSource } from './types';

export const taxonomyTagSchema = z.enum(FIXED_TAXONOMY);
export const articleStatusSchema = z.enum(ARTICLE_STATUSES);
export const lengthFilterSchema = z.enum(LENGTH_FILTERS);
export const eraFilterSchema = z.enum(ERA_FILTERS);

const normalizedTagsSchema = z
  .array(z.string())
  .optional()
  .transform((rawTags): TaxonomyTag[] | undefined => {
    if (!rawTags) return undefined;
    const deduped: TaxonomyTag[] = [];
    for (const raw of rawTags) {
      const norm = raw.trim().toLowerCase();
      if (isTaxonomyTag(norm) && !deduped.includes(norm)) {
        deduped.push(norm);
        if (deduped.length >= MAX_TAGS_PER_ARTICLE) break;
      }
    }
    return deduped.length > 0 ? deduped : undefined;
  });

export const randomQuerySchema = z
  .object({
    count: z
      .string()
      .optional()
      .transform((val) => (val === undefined || val === '' ? 3 : Number.parseInt(val, 10)))
      .refine((n) => !Number.isNaN(n) && n >= 1, {
        message: 'Invalid count parameter; expected integer 1..5',
      })
      .transform((n) => Math.min(5, n)),
    tag: z
      .string()
      .optional()
      .transform((val) => val?.trim().toLowerCase() ?? '')
      .refine((norm) => !norm || norm === 'all' || norm === 'any' || isTaxonomyTag(norm), {
        message: `Invalid tag. Allowed: ${FIXED_TAXONOMY.join(', ')}`,
      })
      .transform((norm): TaxonomyTag | null => (isTaxonomyTag(norm) ? norm : null)),
    length: z
      .string()
      .optional()
      .transform((val) => val?.trim().toLowerCase() || 'any')
      .refine(isLengthFilter, {
        message: 'Invalid length parameter; expected any | quick | medium | deep',
      }),
    era: z
      .string()
      .optional()
      .transform((val) => val?.trim().toLowerCase() || 'any')
      .refine(isEraFilter, {
        message: 'Invalid era parameter; expected any | recent | classic',
      }),
    exclude: z
      .string()
      .optional()
      .transform(
        (val) =>
          new Set(
            (val ?? '')
              .split(',')
              .map((id) => id.trim())
              .filter(Boolean),
          ),
      ),
  })
  .transform(({ exclude: excludeIds, ...rest }) => ({ ...rest, excludeIds }));

export const updateStatusBodySchema = z.object({
  status: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim().toLowerCase() : val),
    articleStatusSchema,
  ),
});

export const validateSourceBodySchema = z.object({
  url: z.string().trim().min(1, 'Feed URL is required.'),
});

export const addSourceBodySchema = z.object({
  name: z.string().trim().optional(),
  url: z.string().trim().min(1, 'Feed URL is required.'),
  tags: normalizedTagsSchema,
});

export const feedSourceSchema = z
  .object({
    name: z.string().trim().min(1, 'Feed name is required.'),
    url: z
      .string()
      .trim()
      .refine((val) => /^https?:\/\//i.test(val), 'Feed URL must start with http:// or https://.'),
    tags: normalizedTagsSchema,
  })
  .transform(({ name, url, tags }): FeedSource =>
    tags && tags.length > 0 ? { name, url, tags } : { name, url },
  );

export const putSourcesBodySchema = z
  .union([z.array(feedSourceSchema), z.object({ sources: z.array(feedSourceSchema) })])
  .transform((body): FeedSource[] => (Array.isArray(body) ? body : body.sources));

export const ingestBodySchema = z.object({
  maxNewPerRun: z.number().int().positive().optional(),
});
