import type { AdminSourcesResponse, FeedSource } from '@shared/types';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { AdminPage } from './AdminPage';

const INITIAL_SOURCES: FeedSource[] = [
  { name: 'Kernel Blog', url: 'https://kernel.example.com/rss.xml', tags: ['linux'] },
];

const INITIAL_RESPONSE: AdminSourcesResponse = {
  sources: INITIAL_SOURCES,
  stats: {
    totalFeeds: 1,
    totalArticles: 14,
    articleCountBySource: { 'Kernel Blog': 14 },
  },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AdminPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays feed & article stats and supports discovered-URL validation recovery', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/api/admin/sources' && (!init?.method || init.method === 'GET')) {
        return jsonResponse(INITIAL_RESPONSE);
      }
      if (url === '/api/admin/sources' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { url: string };
        if (body.url === 'https://blog.example.com/') {
          return jsonResponse(
            {
              error: 'Not a feed, found one at https://blog.example.com/atom.xml',
              suggestedUrl: 'https://blog.example.com/atom.xml',
            },
            422,
          );
        }
        const added: FeedSource = { name: 'Discovered Blog', url: body.url };
        return jsonResponse(
          {
            source: added,
            sources: [...INITIAL_SOURCES, added],
            validation: { feedTitle: 'Discovered Blog', itemCount: 9, sampleTitle: 'Hello' },
          },
          201,
        );
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });

    renderWithProviders(<AdminPage />, { initialEntries: ['/admin'] });

    // Stats badges render
    expect(await screen.findByText('Kernel Blog')).toBeInTheDocument();
    expect(screen.getByText('1 feed')).toBeInTheDocument();
    expect(screen.getAllByText('14 articles').length).toBeGreaterThanOrEqual(2);

    // Submit homepage URL -> 422 with "Use discovered URL" button
    const urlInput = screen.getByLabelText('Feed URL');
    await user.type(urlInput, 'https://blog.example.com/');
    await user.click(screen.getByRole('button', { name: /Validate & Add Feed/i }));

    const useDiscoveredBtn = await screen.findByRole('button', { name: /Use discovered URL/i });
    await user.click(useDiscoveredBtn);
    expect(urlInput).toHaveValue('https://blog.example.com/atom.xml');

    // Submit again with discovered URL -> succeeds
    await user.click(screen.getByRole('button', { name: /Validate & Add Feed/i }));
    expect(await screen.findByText('Discovered Blog')).toBeInTheDocument();
    expect(screen.getByText(/verified 9 feed items/i)).toBeInTheDocument();
  });

  it('supports inline editing of feed name and fallback tags', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/api/admin/sources' && (!init?.method || init.method === 'GET')) {
        return jsonResponse(INITIAL_RESPONSE);
      }
      if (url === '/api/admin/sources' && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { sources: FeedSource[] };
        return jsonResponse({ sources: body.sources });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });

    renderWithProviders(<AdminPage />, { initialEntries: ['/admin'] });

    expect(await screen.findByText('Kernel Blog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Edit$/i }));

    // Add 'Performance' fallback tag inside edit mode (last matching button is in the feed row)
    const perfButtons = screen.getAllByRole('button', { name: 'Performance' });
    await user.click(perfButtons.at(-1)!);

    await user.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/admin/sources',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({
            sources: [
              {
                name: 'Kernel Blog',
                url: 'https://kernel.example.com/rss.xml',
                tags: ['linux', 'performance'],
              },
            ],
          }),
        }),
      );
    });
    expect(await screen.findByText('#performance')).toBeInTheDocument();
  });

  it('filters configured feeds by search text and tag, and paginates across pages', async () => {
    const user = userEvent.setup();
    const manySources: FeedSource[] = Array.from({ length: 12 }, (_, idx) => ({
      name: `Feed ${String(idx + 1).padStart(2, '0')}`,
      url: `https://feed-${idx + 1}.example.com/rss.xml`,
      tags: idx % 2 === 0 ? ['linux'] : ['database'],
    }));

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({
        sources: manySources,
        stats: { totalFeeds: 12, totalArticles: 0, articleCountBySource: {} },
      }),
    );

    renderWithProviders(<AdminPage />, { initialEntries: ['/admin'] });

    // Page 1 shows 10 feeds (Feed 01..Feed 10)
    expect(await screen.findByText('Feed 01')).toBeInTheDocument();
    expect(screen.getByText('Feed 10')).toBeInTheDocument();
    expect(screen.queryByText('Feed 11')).not.toBeInTheDocument();
    expect(screen.getByText('Page 1 / 2')).toBeInTheDocument();

    // Navigate to page 2 -> shows Feed 11 and Feed 12
    await user.click(screen.getByRole('button', { name: /Next/i }));
    expect(screen.getByText('Feed 11')).toBeInTheDocument();
    expect(screen.getByText('Feed 12')).toBeInTheDocument();
    expect(screen.queryByText('Feed 01')).not.toBeInTheDocument();

    // Filter by Databases tag -> resets to page 1 and shows 6 even-numbered feeds (Feed 02, 04, ..., 12)
    const dbFilterButtons = screen.getAllByRole('button', { name: 'Databases' });
    await user.click(dbFilterButtons.at(-1)!);
    expect(screen.getByText('Feed 02')).toBeInTheDocument();
    expect(screen.queryByText('Feed 01')).not.toBeInTheDocument();

    // Further narrow by search input
    const searchInput = screen.getByLabelText('Filter configured feeds');
    await user.type(searchInput, 'feed-12');
    expect(screen.getByText('Feed 12')).toBeInTheDocument();
    expect(screen.queryByText('Feed 02')).not.toBeInTheDocument();

    // Clear resets both filters
    await user.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.getByText('Feed 01')).toBeInTheDocument();
  });
});
