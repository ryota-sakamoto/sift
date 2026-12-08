import {
  ARTICLE_TYPES,
  FIXED_TAXONOMY,
  MAX_TAGS_PER_ARTICLE,
  isArticleType,
  isTaxonomyTag,
  type ArticleType,
  type TaxonomyTag,
} from '../shared/taxonomy';
import {
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_WORKERS_AI_MODEL,
  type Env,
} from './types';

export interface ClassificationInput {
  title: string;
  sourceName: string;
  url: string;
  rawExcerpt: string;
}

export interface ClassificationResult {
  summaryOneLiner: string;
  articleType: ArticleType;
  evergreenScore: number;
  tags: TaxonomyTag[];
}

export interface ArticleClassifier {
  classify(input: ClassificationInput): Promise<ClassificationResult>;
}

const SYSTEM_PROMPT = `You are a technical editor curating high-signal software engineering articles.
Analyze the article title, source, and excerpt, and return STRICT JSON matching this exact schema:
{
  "summaryOneLiner": string,
  "articleType": one of ${JSON.stringify(ARTICLE_TYPES)},
  "evergreenScore": integer from 1 to 5,
  "tags": array of 0 to ${MAX_TAGS_PER_ARTICLE} strings strictly from ${JSON.stringify(FIXED_TAXONOMY)}
}

Guidelines:
- summaryOneLiner: 1-2 crisp sentences (max 220 chars) explaining WHY an experienced engineer would want to read this article. No filler like "This article discusses...".
- articleType:
  - "deep-dive": in-depth technical internals, design, benchmarks, or architecture explanation
  - "postmortem": incident report, outage analysis, root-cause investigation, or debugging war story
  - "tutorial": practical how-to guide or hands-on walkthrough
  - "opinion": engineering essay, trade-off analysis, or lessons learned
  - "news": product release notes, version announcements, funding, or ephemeral news
  - "pr-event": conference promos, hiring posts, marketing fluff, or company events
- evergreenScore (1-5):
  - 5: timeless foundational concepts, internals, or classic postmortem still valuable 5+ years later
  - 4: durable engineering lessons or architecture insights relevant for years
  - 3: solid technical piece with medium-term relevance
  - 2: tied to a specific short-lived release or current trend
  - 1: ephemeral news, announcement, or promotional event
- tags: pick up to ${MAX_TAGS_PER_ARTICLE} most accurate tags ONLY from the allowed list. Never invent new tags.
Return ONLY valid JSON with no extra prose.`;

const CLASSIFICATION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summaryOneLiner: { type: 'string' },
    articleType: { type: 'string', enum: [...ARTICLE_TYPES] },
    evergreenScore: { type: 'integer', minimum: 1, maximum: 5 },
    tags: {
      type: 'array',
      items: { type: 'string', enum: [...FIXED_TAXONOMY] },
      maxItems: MAX_TAGS_PER_ARTICLE,
    },
  },
  required: ['summaryOneLiner', 'articleType', 'evergreenScore', 'tags'],
  additionalProperties: false,
} as const;

function buildUserPrompt(input: ClassificationInput): string {
  return [
    `Source: ${input.sourceName}`,
    `Title: ${input.title}`,
    `URL: ${input.url}`,
    `Excerpt:\n${input.rawExcerpt.slice(0, 2000)}`,
  ].join('\n');
}

/**
 * Extracts and parses a JSON object from raw LLM output (handling optional markdown code fences).
 */
export function extractJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== 'string') {
    throw new Error('LLM returned non-string, non-object response');
  }

  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fallback: locate the outermost JSON object braces
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }

  throw new Error('Unable to parse JSON object from LLM classification output');
}

/**
 * Strictly validates and normalizes raw LLM JSON into a safe ClassificationResult.
 */
export function validateClassificationPayload(
  payload: Record<string, unknown>,
  fallbackTitle: string,
): ClassificationResult {
  const rawSummary =
    typeof payload.summaryOneLiner === 'string' ? payload.summaryOneLiner.trim() : '';
  const summaryOneLiner = (rawSummary || fallbackTitle).replace(/\s+/g, ' ').slice(0, 280);

  const rawType =
    typeof payload.articleType === 'string' ? payload.articleType.trim().toLowerCase() : '';
  const articleType: ArticleType = isArticleType(rawType) ? rawType : 'deep-dive';

  const rawScore = Number(payload.evergreenScore);
  const evergreenScore = Number.isFinite(rawScore)
    ? Math.min(5, Math.max(1, Math.round(rawScore)))
    : 3;

  const rawTags = Array.isArray(payload.tags) ? payload.tags : [];
  const dedupedTags: TaxonomyTag[] = [];
  for (const tag of rawTags) {
    if (typeof tag !== 'string') continue;
    const normalized = tag.trim().toLowerCase();
    if (isTaxonomyTag(normalized) && !dedupedTags.includes(normalized)) {
      dedupedTags.push(normalized);
      if (dedupedTags.length >= MAX_TAGS_PER_ARTICLE) break;
    }
  }

  return {
    summaryOneLiner,
    articleType,
    evergreenScore,
    tags: dedupedTags,
  };
}

async function classifyWithWorkersAi(
  ai: Ai,
  model: string,
  input: ClassificationInput,
): Promise<ClassificationResult> {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: buildUserPrompt(input) },
  ];

  // Workers AI supports response_format json_schema on Llama 3.1+ models
  const rawResult = (await ai.run(
    model as Parameters<Ai['run']>[0],
    {
      messages,
      temperature: 0.2,
      max_tokens: 320,
      response_format: {
        type: 'json_schema',
        json_schema: CLASSIFICATION_JSON_SCHEMA,
      },
    } as Record<string, unknown>,
  )) as { response?: unknown } | string;

  const responsePayload =
    typeof rawResult === 'object' && rawResult !== null && 'response' in rawResult
      ? rawResult.response
      : rawResult;

  const obj = extractJsonObject(responsePayload);
  return validateClassificationPayload(obj, input.title);
}

async function classifyWithOpenAiCompatible(
  env: Env,
  input: ClassificationInput,
  fetchFn: typeof fetch = fetch,
): Promise<ClassificationResult> {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is required when LLM_PROVIDER is "openai-compatible"');
  }

  const baseUrl = (env.OPENAI_BASE_URL || DEFAULT_OPENAI_BASE_URL).replace(/\/+$/, '');
  const model = env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL;

  const res = await fetchFn(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 320,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(input) },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `OpenAI-compatible LLM request failed (${res.status}): ${errText.slice(0, 200)}`,
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  const obj = extractJsonObject(content);
  return validateClassificationPayload(obj, input.title);
}

export function createClassifier(env: Env, fetchFn: typeof fetch = fetch): ArticleClassifier {
  const provider = (env.LLM_PROVIDER || 'workers-ai').toLowerCase();

  return {
    async classify(input: ClassificationInput): Promise<ClassificationResult> {
      if (provider === 'openai-compatible') {
        return classifyWithOpenAiCompatible(env, input, fetchFn);
      }

      if (env.AI) {
        const model = env.WORKERS_AI_MODEL || DEFAULT_WORKERS_AI_MODEL;
        return classifyWithWorkersAi(env.AI, model, input);
      }

      if (env.OPENAI_API_KEY) {
        return classifyWithOpenAiCompatible(env, input, fetchFn);
      }

      throw new Error(
        'No LLM classifier configured: bind Workers AI (`AI`) or set `LLM_PROVIDER=openai-compatible` with `OPENAI_API_KEY`.',
      );
    },
  };
}
