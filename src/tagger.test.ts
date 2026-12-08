import { describe, expect, it } from 'vitest';
import { deriveTags } from './tagger';

describe('deterministic tagger', () => {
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

  it('falls back to source default tags when no keywords or categories match', () => {
    const tags = deriveTags({
      title: 'Notes from a Weekend Experiment',
      rawExcerpt: 'Just thinking aloud about how small tools compound over time.',
      sourceTags: ['architecture', 'linux'],
    });

    expect(tags).toEqual(['architecture', 'linux']);
  });
});
