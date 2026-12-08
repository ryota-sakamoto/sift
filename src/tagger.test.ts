import { describe, expect, it } from 'vitest';
import { deriveFeedTags, deriveTags, resolveFeedTags } from './tagger';

describe('deterministic article & feed tagger', () => {
  it('assigns taxonomy tags from RSS categories and keywords up to 3 tags', () => {
    const tags = deriveTags({
      title: 'How Linux io_uring Improves Postgres Latency',
      rawExcerpt: 'Benchmarking async kernel I/O and WAL writes on NVMe SSDs.',
      categories: ['database', 'Linux Kernel'],
    });

    expect(tags.length).toBeLessThanOrEqual(3);
    expect(tags).toContain('database');
    expect(tags).toContain('linux');
    expect(tags).toContain('performance');
  });

  it('fills remaining article tag slots up to 3 from feed tags and falls back when 0 keywords match', () => {
    const filled = deriveTags({
      title: 'Postgres MVCC Internals',
      rawExcerpt: 'How tuple visibility works across snapshots.',
      sourceTags: ['database', 'architecture', 'performance'],
    });
    expect(filled).toEqual(['database', 'architecture', 'performance']);

    const fallback = deriveTags({
      title: 'Notes from a Weekend Experiment',
      rawExcerpt: 'Just thinking aloud about how small tools compound over time.',
      sourceTags: ['architecture', 'linux'],
    });
    expect(fallback).toEqual(['architecture', 'linux']);
  });

  it('derives feed-level tags from feed title and sample items while filtering stray noise', () => {
    const feedTags = deriveFeedTags({
      feedTitle: 'Postgres & Storage Engineering',
      items: [
        {
          title: 'Tuning B-Tree Indexes and WAL Checkpoints',
          excerpt: 'Reducing write tail latency on NVMe drives.',
          categories: ['Database'],
        },
        {
          title: 'Understanding MVCC Vacuum Throughput',
          excerpt: 'Benchmarking query planner improvements in PostgreSQL.',
        },
        {
          title: 'Release Notes',
          excerpt: 'Updated our Docker image.', // single low-score mention should not pollute feed tags
        },
      ],
    });

    expect(feedTags).toEqual(['database', 'performance']);
  });

  it('supports async pluggable FeedTagger implementations and sanitizes output to FIXED_TAXONOMY', async () => {
    const tags = await resolveFeedTags(
      {
        feedTitle: 'Custom Feed',
        items: [{ title: 'Post 1' }],
      },
      async () => ['Distributed Systems', 'hallucinated-tag', 'LINUX', 'database', 'security'],
    );

    expect(tags).toEqual(['distributed-systems', 'linux', 'database']);
  });
});
