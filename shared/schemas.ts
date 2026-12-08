import { z } from 'zod';
import {
  ARTICLE_STATUSES,
  FIXED_TAXONOMY,
  MAX_TAGS_PER_ARTICLE,
  isTaxonomyTag,
  type TaxonomyTag,
} from './taxonomy';

export const taxonomyTagSchema = z.enum(FIXED_TAXONOMY);
export const articleStatusSchema = z.enum(ARTICLE_STATUSES);
export const lengthFilterSchema = z.enum(['any', 'quick', 'medium', 'deep']);
export const eraFilterSchema = z.enum(['any', 'recent', 'classic']);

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

export const randomQuerySchema = z.object({
  count: z
    .string()
    .optional()
    .refine(
      (val) => {
        if (val === undefined || val === '') return true;
        const parsed = Number.parseInt(val, 10);
        return !Number.isNaN(parsed) && parsed >= 1;
      },
      { message: 'Invalid count parameter; expected integer 1..5' },
    ),
  tag: z
    .string()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        const norm = val.trim().toLowerCase();
        return norm === 'all' || norm === 'any' || isTaxonomyTag(norm);
      },
      { message: `Invalid tag. Allowed: ${FIXED_TAXONOMY.join(', ')}` },
    ),
  length: z
    .string()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        return lengthFilterSchema.safeParse(val.trim().toLowerCase()).success;
      },
      { message: 'Invalid length parameter; expected any | quick | medium | deep' },
    ),
  era: z
    .string()
    .optional()
    .refine(
      (val) => {
        if (!val) return true;
        return eraFilterSchema.safeParse(val.trim().toLowerCase()).success;
      },
      { message: 'Invalid era parameter; expected any | recent | classic' },
    ),
  exclude: z.string().optional(),
});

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

export const feedSourceSchema = z.object({
  name: z.string().trim().min(1, 'Feed name is required.'),
  url: z
    .string()
    .trim()
    .refine((val) => /^https?:\/\//i.test(val), 'Feed URL must start with http:// or https://.'),
  tags: normalizedTagsSchema,
});

export const putSourcesBodySchema = z.union([
  z.array(feedSourceSchema),
  z.object({ sources: z.array(feedSourceSchema) }),
]);

export const ingestBodySchema = z.object({
  maxNewPerRun: z.number().int().positive().optional(),
});
