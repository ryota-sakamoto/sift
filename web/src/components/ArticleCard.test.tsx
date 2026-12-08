import type { ArticleStatus, TaxonomyTag } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { ArticleCard } from './ArticleCard';

const SAMPLE_ARTICLE: Article = {
  id: 'art-123',
  sourceName: 'Kernel Notes',
  title: 'Understanding io_uring Submission Queues',
  url: 'https://example.com/io-uring',
  publishedAt: '2025-04-18T12:00:00.000Z',
  rawExcerpt: 'Full excerpt text.',
  readingTimeMin: 11,
  summaryOneLiner: 'Walks through ring buffer memory barriers in Linux async I/O.',
  tags: ['linux', 'performance'],
  status: 'unread',
};

describe('ArticleCard', () => {
  it('renders article metadata, external link, tags, and discover action buttons', async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn<(id: string, status: ArticleStatus) => void>();
    const onTagClick = vi.fn<(tag: TaxonomyTag) => void>();

    renderWithProviders(
      <ArticleCard
        article={SAMPLE_ARTICLE}
        onStatusChange={onStatusChange}
        onTagClick={onTagClick}
      />,
    );

    expect(screen.getByText('Kernel Notes')).toBeInTheDocument();
    expect(screen.getByText('2025-04')).toBeInTheDocument();
    expect(screen.getByText('11m')).toBeInTheDocument();
    expect(screen.getByText(SAMPLE_ARTICLE.summaryOneLiner)).toBeInTheDocument();

    const titleLink = screen.getByRole('link', { name: /Understanding io_uring/i });
    expect(titleLink).toHaveAttribute('href', 'https://example.com/io-uring');
    expect(titleLink).toHaveAttribute('target', '_blank');

    await user.click(screen.getByRole('button', { name: '#linux' }));
    expect(onTagClick).toHaveBeenCalledWith('linux');

    await user.click(screen.getByRole('button', { name: /Bookmark/i }));
    expect(onStatusChange).toHaveBeenCalledWith('art-123', 'bookmarked');

    await user.click(screen.getByRole('button', { name: /Done/i }));
    expect(onStatusChange).toHaveBeenCalledWith('art-123', 'done');

    await user.click(screen.getByRole('button', { name: /Mute/i }));
    expect(onStatusChange).toHaveBeenCalledWith('art-123', 'muted');
  });

  it('renders dismissed state with Undo action restoring unread status', async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn<(id: string, status: ArticleStatus) => void>();

    renderWithProviders(
      <ArticleCard article={SAMPLE_ARTICLE} dismissedAs="done" onStatusChange={onStatusChange} />,
    );

    expect(screen.getByText('Marked as done')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Undo/i }));
    expect(onStatusChange).toHaveBeenCalledWith('art-123', 'unread');
  });

  it('renders bookmark mode actions', async () => {
    const user = userEvent.setup();
    const onStatusChange = vi.fn<(id: string, status: ArticleStatus) => void>();

    renderWithProviders(
      <ArticleCard
        article={{ ...SAMPLE_ARTICLE, status: 'bookmarked' }}
        mode="bookmark"
        onStatusChange={onStatusChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Return to Pool/i }));
    expect(onStatusChange).toHaveBeenCalledWith('art-123', 'unread');
  });
});
