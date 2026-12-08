import { describe, expect, it, vi } from 'vitest';
import { createClassifier, extractJsonObject, validateClassificationPayload } from './classifier';
import type { Env } from './types';

describe('LLM classification parsing and validation', () => {
  it('extracts JSON from markdown fences and prose', () => {
    const raw =
      'Here is the JSON:\n```json\n{"summaryOneLiner":"Great post","articleType":"deep-dive","evergreenScore":5,"tags":["linux"]}\n```';
    const parsed = extractJsonObject(raw);
    expect(parsed.articleType).toBe('deep-dive');
  });

  it('enforces fixed taxonomy, tag cap, and score bounds', () => {
    const validated = validateClassificationPayload(
      {
        summaryOneLiner: 'Explains MVCC vacuum pitfalls in Postgres.',
        articleType: 'postmortem',
        evergreenScore: 99,
        tags: ['DATABASE', 'made-up-tag', 'performance', 'architecture', 'linux'],
      },
      'Fallback title',
    );

    expect(validated.articleType).toBe('postmortem');
    expect(validated.evergreenScore).toBe(5);
    expect(validated.tags).toEqual(['database', 'performance', 'architecture']);
  });

  it('uses Workers AI binding when configured', async () => {
    const run = vi.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({
      response: {
        summaryOneLiner: 'Walks through Raft log compaction edge cases.',
        articleType: 'deep-dive',
        evergreenScore: 5,
        tags: ['distributed-systems', 'database'],
      },
    });

    const env = {
      SIFT_KV: {} as KVNamespace,
      AI: { run } as unknown as Ai,
      LLM_PROVIDER: 'workers-ai',
    } satisfies Env;

    const classifier = createClassifier(env);
    const res = await classifier.classify({
      title: 'Raft Snapshots in Production',
      sourceName: 'Systems Blog',
      url: 'https://example.com/raft',
      rawExcerpt: 'Long excerpt about Raft snapshots...',
    });

    expect(run).toHaveBeenCalledTimes(1);
    expect(res.tags).toEqual(['distributed-systems', 'database']);
    expect(res.evergreenScore).toBe(5);
  });

  it('uses OpenAI-compatible HTTP endpoint when LLM_PROVIDER=openai-compatible', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summaryOneLiner: 'How zero-copy networking cuts tail latency.',
                  articleType: 'deep-dive',
                  evergreenScore: 4,
                  tags: ['networking', 'linux', 'performance'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const env = {
      SIFT_KV: {} as KVNamespace,
      LLM_PROVIDER: 'openai-compatible',
      OPENAI_API_KEY: 'test-key',
      OPENAI_BASE_URL: 'https://llm.example.com/v1',
      OPENAI_MODEL: 'gpt-4o-mini',
    } satisfies Env;

    const classifier = createClassifier(env, mockFetch as unknown as typeof fetch);
    const res = await classifier.classify({
      title: 'Zero-Copy Sockets',
      sourceName: 'Cloudflare Blog',
      url: 'https://blog.cloudflare.com/zero-copy',
      rawExcerpt: 'Detailed analysis of MSG_ZEROCOPY...',
    });

    expect(mockFetch).toHaveBeenCalledWith(
      'https://llm.example.com/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(res.tags).toEqual(['networking', 'linux', 'performance']);
  });
});
