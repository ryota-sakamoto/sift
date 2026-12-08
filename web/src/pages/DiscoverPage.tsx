import {
  Box,
  Button,
  Callout,
  Card,
  Container,
  Flex,
  Grid,
  Heading,
  Link as RadixLink,
  Skeleton,
  Text,
} from '@radix-ui/themes';
import {
  isEraFilter,
  isLengthFilter,
  isTaxonomyTag,
  type ArticleStatus,
  type TaxonomyTag,
} from '@shared/taxonomy';
import type { Article, RandomQueryFilters } from '@shared/types';
import { AlertCircle, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import useSWR from 'swr';
import { fetchRandomArticles, updateArticleStatus } from '../api';
import { ArticleCard } from '../components/ArticleCard';
import { FilterBar } from '../components/FilterBar';
import { TopBar } from '../components/TopBar';

const DISCOVER_CARD_COUNT = 3;

const DEFAULT_FILTERS: RandomQueryFilters = {
  tag: null,
  length: 'any',
  era: 'any',
};

const EMPTY_ARTICLES: Article[] = [];
const EMPTY_EXCLUDE: string[] = [];
const EMPTY_ID_SET: ReadonlySet<string> = new Set();

export function parseFiltersFromSearchParams(params: URLSearchParams): RandomQueryFilters {
  const rawTopic = (params.get('topic') ?? params.get('tag') ?? '').trim().toLowerCase();
  const rawLength = (params.get('length') ?? '').trim().toLowerCase();
  const rawEra = (params.get('era') ?? '').trim().toLowerCase();

  return {
    tag: isTaxonomyTag(rawTopic) ? rawTopic : null,
    length: isLengthFilter(rawLength) ? rawLength : DEFAULT_FILTERS.length,
    era: isEraFilter(rawEra) ? rawEra : DEFAULT_FILTERS.era,
  };
}

export function filtersToSearchParams(filters: RandomQueryFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.tag) params.set('topic', filters.tag);
  if (filters.length !== 'any') params.set('length', filters.length);
  if (filters.era !== 'any') params.set('era', filters.era);
  return params;
}

interface RollState {
  filterKey: string;
  exclude: string[];
  roll: number;
  dismissedIds: ReadonlySet<string>;
}

export function DiscoverPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = parseFiltersFromSearchParams(searchParams);
  const filterKey = filtersToSearchParams(filters).toString();

  const [rollState, setRollState] = useState<RollState>({
    filterKey,
    exclude: EMPTY_EXCLUDE,
    roll: 0,
    dismissedIds: EMPTY_ID_SET,
  });
  const [isLuckyLoading, setIsLuckyLoading] = useState(false);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [luckyNotice, setLuckyNotice] = useState<{ title: string; url: string } | null>(null);

  const isCurrentFilter = rollState.filterKey === filterKey;
  const activeExclude = isCurrentFilter ? rollState.exclude : EMPTY_EXCLUDE;
  const activeRoll = isCurrentFilter ? rollState.roll : 0;
  const dismissedIds = isCurrentFilter ? rollState.dismissedIds : EMPTY_ID_SET;

  const {
    data,
    error: fetchError,
    isLoading,
  } = useSWR(
    ['random', filterKey, activeExclude, activeRoll] as const,
    () => fetchRandomArticles(filters, activeExclude, DISCOVER_CARD_COUNT),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 0,
    },
  );

  const articles = data?.articles ?? EMPTY_ARTICLES;
  const errorMessage = actionError ?? (fetchError instanceof Error ? fetchError.message : null);

  const handleFilterChange = useCallback(
    (nextFilters: RandomQueryFilters) => {
      setActionError(null);
      setLuckyNotice(null);
      const nextParams = filtersToSearchParams(nextFilters);
      const nextKey = nextParams.toString();
      setRollState((prev) => ({
        filterKey: nextKey,
        exclude: EMPTY_EXCLUDE,
        roll: prev.filterKey === nextKey ? prev.roll + 1 : 0,
        dismissedIds: EMPTY_ID_SET,
      }));
      setSearchParams(nextParams);
    },
    [setSearchParams],
  );

  const handleReroll = useCallback(() => {
    setActionError(null);
    setLuckyNotice(null);
    setRollState((prev) => ({
      filterKey,
      exclude: articles.map((a) => a.id),
      roll: prev.filterKey === filterKey ? prev.roll + 1 : 1,
      dismissedIds: EMPTY_ID_SET,
    }));
  }, [filterKey, articles]);

  const handleLucky = useCallback(async () => {
    setIsLuckyLoading(true);
    setActionError(null);
    setLuckyNotice(null);

    // Open blank window synchronously during user click to avoid popup blockers
    const popup = window.open('', '_blank');
    if (popup) {
      popup.opener = null;
    }

    try {
      const result = await fetchRandomArticles(
        filters,
        articles.map((a) => a.id),
        1,
      );
      const picked = result.articles[0];
      if (!picked) {
        popup?.close();
        setActionError('No matching articles available for "I\'m Feeling Lucky" right now.');
        return;
      }

      if (popup && !popup.closed) {
        popup.location.href = picked.url;
      } else {
        setLuckyNotice({ title: picked.title, url: picked.url });
      }
    } catch (err) {
      popup?.close();
      setActionError(err instanceof Error ? err.message : 'Failed to fetch a lucky article');
    } finally {
      setIsLuckyLoading(false);
    }
  }, [filters, articles]);

  const handleStatusChange = useCallback(
    async (id: string, status: ArticleStatus) => {
      setUpdatingIds((prev) => new Set(prev).add(id));
      setActionError(null);

      try {
        await updateArticleStatus(id, status);
        setRollState((prev) => {
          const base =
            prev.filterKey === filterKey
              ? prev
              : {
                  filterKey,
                  exclude: EMPTY_EXCLUDE,
                  roll: 0,
                  dismissedIds: EMPTY_ID_SET,
                };
          const nextDismissed = new Set(base.dismissedIds);
          if (status === 'unread') {
            nextDismissed.delete(id);
          } else {
            nextDismissed.add(id);
          }
          return { ...base, dismissedIds: nextDismissed };
        });
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to update article status');
      } finally {
        setUpdatingIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    },
    [filterKey],
  );

  const handleTagBadgeClick = useCallback(
    (tag: TaxonomyTag) => {
      handleFilterChange({
        ...filters,
        tag: filters.tag === tag ? null : tag,
      });
    },
    [filters, handleFilterChange],
  );

  // Keyboard shortcut: press `r` to reroll in Discover view
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        if (!isLoading) {
          handleReroll();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLoading, handleReroll]);

  const hasActiveFilters =
    filters.tag !== null || filters.length !== 'any' || filters.era !== 'any';

  return (
    <Box minHeight="100vh">
      <TopBar />

      <Container asChild size="4" px={{ initial: '4', sm: '6' }} py={{ initial: '5', sm: '6' }}>
        <main>
          <Flex direction="column" gap="5">
            {errorMessage && (
              <Callout.Root color="red" role="alert">
                <Callout.Icon>
                  <AlertCircle size={16} />
                </Callout.Icon>
                <Flex align="center" justify="between" gap="3" style={{ width: '100%' }}>
                  <Callout.Text>{errorMessage}</Callout.Text>
                  {actionError && (
                    <Button
                      type="button"
                      size="1"
                      variant="ghost"
                      color="red"
                      onClick={() => setActionError(null)}
                    >
                      Dismiss
                    </Button>
                  )}
                </Flex>
              </Callout.Root>
            )}

            {luckyNotice && (
              <Callout.Root color="amber">
                <Callout.Icon>
                  <Sparkles size={16} />
                </Callout.Icon>
                <Flex
                  align="center"
                  justify="between"
                  gap="3"
                  wrap="wrap"
                  style={{ width: '100%' }}
                >
                  <Callout.Text>
                    Popup was blocked. Open your lucky pick:{' '}
                    <RadixLink
                      href={luckyNotice.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      weight="bold"
                      underline="always"
                    >
                      {luckyNotice.title}
                    </RadixLink>
                  </Callout.Text>
                  <Button
                    type="button"
                    size="1"
                    variant="ghost"
                    color="amber"
                    onClick={() => setLuckyNotice(null)}
                  >
                    Dismiss
                  </Button>
                </Flex>
              </Callout.Root>
            )}

            <FilterBar
              filters={filters}
              onChange={handleFilterChange}
              onReroll={handleReroll}
              onLucky={() => void handleLucky()}
              isLoading={isLoading}
              isLuckyLoading={isLuckyLoading}
              disabled={isLoading}
            />

            {isLoading ? (
              <Grid columns={{ initial: '1', sm: '2', md: '3' }} gap="4">
                {Array.from({ length: DISCOVER_CARD_COUNT }).map((_, idx) => (
                  <Card key={idx} size="2">
                    <Flex direction="column" gap="3">
                      <Flex justify="between">
                        <Skeleton width="45%" height="14px" />
                        <Skeleton width="36px" height="16px" />
                      </Flex>
                      <Skeleton width="92%" height="22px" />
                      <Skeleton width="68%" height="22px" />
                      <Skeleton width="100%" height="15px" />
                      <Skeleton width="82%" height="15px" />
                      <Skeleton width="100%" height="28px" mt="2" />
                    </Flex>
                  </Card>
                ))}
              </Grid>
            ) : articles.length === 0 ? (
              <Card size="4" variant="surface" className="sift-empty-state">
                <Flex
                  direction="column"
                  align="center"
                  gap="3"
                  py="6"
                  style={{ textAlign: 'center' }}
                >
                  <SlidersHorizontal size={22} strokeWidth={1.75} color="var(--gray-9)" />
                  <Heading as="h2" size="4">
                    No articles match right now
                  </Heading>
                  <Text size="2" color="gray" style={{ maxWidth: 440 }}>
                    {hasActiveFilters
                      ? 'Try relaxing a filter, or reroll after new feeds are ingested.'
                      : 'Your unread pool is empty. Add feeds and run ingestion from Admin.'}
                  </Text>
                  <Flex align="center" justify="center" gap="2" wrap="wrap" mt="2">
                    {hasActiveFilters ? (
                      <Button
                        type="button"
                        size="2"
                        variant="outline"
                        onClick={() => handleFilterChange(DEFAULT_FILTERS)}
                      >
                        Reset filters
                      </Button>
                    ) : (
                      <Button asChild size="2" variant="outline">
                        <Link to="/admin">Open Admin</Link>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="2"
                      variant="solid"
                      highContrast
                      onClick={handleReroll}
                    >
                      <RefreshCw size={14} />
                      Try Reroll
                    </Button>
                  </Flex>
                </Flex>
              </Card>
            ) : (
              <Grid
                asChild
                columns={{ initial: '1', sm: '2', md: '3' }}
                gap="4"
                aria-label="Curated article hand"
              >
                <section>
                  {articles.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                      dismissed={dismissedIds.has(article.id)}
                      isUpdating={updatingIds.has(article.id)}
                      onStatusChange={handleStatusChange}
                      onTagClick={handleTagBadgeClick}
                    />
                  ))}
                </section>
              </Grid>
            )}
          </Flex>
        </main>
      </Container>
    </Box>
  );
}
