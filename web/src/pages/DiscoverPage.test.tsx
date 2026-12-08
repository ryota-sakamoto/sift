import type { Article } from '@shared/types';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { DiscoverPage, filtersToSearchParams, parseFiltersFromSearchParams } from './DiscoverPage';

const MOCK_ARTICLES: Article[] = [
  {
    id: 'art-1',
    sourceName: 'Systems Blog',
    title: 'Raft Consensus Explained',
    url: 'https://example.com/raft',
    publishedAt: '2025-05-01T00:00:00.000Z',
    rawExcerpt: 'Raft excerpt',
    readingTimeMin: 12,
    summaryOneLiner: 'Visual guide to leader election and log replication.',
    tags: ['distributed-systems'],
    status: 'unread',
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function LocationSearchProbe() {
  const { search } = useLocation();
  return <output data-testid="location-search">{search}</output>;
}

describe('DiscoverPage query string helpers', () => {
  it('parses valid query params and safely ignores invalid values', () => {
    expect(
      parseFiltersFromSearchParams(
        new URLSearchParams('topic=linux&length=deep&era=classic&cards=5'),
      ),
    ).toEqual({
      tag: 'linux',
      length: 'deep',
      era: 'classic',
      count: 5,
    });

    expect(
      parseFiltersFromSearchParams(
        new URLSearchParams('topic=invalid&length=huge&era=ancient&cards=99'),
      ),
    ).toEqual({
      tag: null,
      length: 'any',
      era: 'any',
      count: 3,
    });
  });

  it('omits defaults when serializing filters to query string', () => {
    expect(
      filtersToSearchParams({ tag: null, length: 'any', era: 'any', count: 3 }).toString(),
    ).toBe('');
    expect(
      filtersToSearchParams({
        tag: 'database',
        length: 'quick',
        era: 'recent',
        count: 4,
      }).toString(),
    ).toBe('topic=database&length=quick&era=recent&cards=4');
  });
});

describe('DiscoverPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads articles on mount, syncs filters to query string, rerolls on `r`, and supports Undo', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('/api/random')) {
        return jsonResponse({ articles: MOCK_ARTICLES, exhausted: false });
      }
      if (url === '/api/articles/art-1/status') {
        return jsonResponse({ article: { ...MOCK_ARTICLES[0], status: 'done' } });
      }
      return jsonResponse({ error: 'Not found' }, 404);
    });

    renderWithProviders(
      <>
        <DiscoverPage />
        <LocationSearchProbe />
      </>,
    );

    // Initial article rendered
    expect(await screen.findByText('Raft Consensus Explained')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith('/api/random?count=3', expect.anything());

    // Keyboard shortcut `r` triggers reroll with current article ID excluded
    await user.keyboard('r');
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/random?count=3&exclude=art-1', expect.anything());
    });

    // Clicking a topic filter updates URL query string and immediately rerolls
    await user.click(screen.getByRole('button', { name: 'Linux & OS' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith('/api/random?count=3&tag=linux', expect.anything());
    });
    expect(screen.getByTestId('location-search')).toHaveTextContent('?topic=linux');

    // Clicking Done updates status and displays Undo
    await user.click(screen.getByRole('button', { name: /^Done$/i }));
    expect(await screen.findByText('Marked as done')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Undo/i })).toBeInTheDocument();
  });

  it('initializes filters and initial API fetch from URL query string', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse({ articles: MOCK_ARTICLES, exhausted: false }));

    renderWithProviders(<DiscoverPage />, {
      initialEntries: ['/?topic=networking&length=medium&era=classic&cards=4'],
    });

    expect(await screen.findByText('Raft Consensus Explained')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/random?count=4&tag=networking&length=medium&era=classic',
      expect.anything(),
    );
  });
});
