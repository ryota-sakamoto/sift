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
import type { ArticleStatus, TaxonomyTag } from '@shared/taxonomy';
import type { Article, RandomQueryFilters } from '@shared/types';
import { AlertCircle, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import useSWR from 'swr';
import { fetchRandomArticles, updateArticleStatus } from '../api';
import { ArticleCard } from '../components/ArticleCard';
import { FilterBar } from '../components/FilterBar';
import { TopBar } from '../components/TopBar';

const DEFAULT_FILTERS: RandomQueryFilters = {
  count: 3,
  tag: null,
  length: 'any',
  era: 'any',
};

const EMPTY_ARTICLES: Article[] = [];

interface RandomRequestState {
  filters: RandomQueryFilters;
  exclude: string[];
  roll: number;
}

export function DiscoverPage() {
  const [request, setRequest] = useState<RandomRequestState>({
    filters: DEFAULT_FILTERS,
    exclude: [],
    roll: 0,
  });
  const [dismissedMap, setDismissedMap] = useState<
    Record<string, Exclude<ArticleStatus, 'unread'>>
  >({});
  const [isLuckyLoading, setIsLuckyLoading] = useState(false);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [luckyNotice, setLuckyNotice] = useState<{ title: string; url: string } | null>(null);

  const {
    data,
    error: fetchError,
    isLoading,
  } = useSWR(
    ['random', request.filters, request.exclude, request.roll] as const,
    ([, nextFilters, excludeIds]) => fetchRandomArticles(nextFilters, excludeIds),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 0,
    },
  );

  const articles = data?.articles ?? EMPTY_ARTICLES;
  const errorMessage = actionError ?? (fetchError instanceof Error ? fetchError.message : null);

  const handleFilterChange = useCallback((nextFilters: RandomQueryFilters) => {
    setActionError(null);
    setLuckyNotice(null);
    setDismissedMap({});
    setRequest((prev) => ({
      filters: nextFilters,
      exclude: [],
      roll: prev.roll + 1,
    }));
  }, []);

  const handleReroll = useCallback(() => {
    setActionError(null);
    setLuckyNotice(null);
    setDismissedMap({});
    setRequest((prev) => ({
      ...prev,
      exclude: articles.map((a) => a.id),
      roll: prev.roll + 1,
    }));
  }, [articles]);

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
        { ...request.filters, count: 1 },
        articles.map((a) => a.id),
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
  }, [request.filters, articles]);

  const handleStatusChange = useCallback(async (id: string, status: ArticleStatus) => {
    setUpdatingIds((prev) => new Set(prev).add(id));
    setActionError(null);

    try {
      await updateArticleStatus(id, status);
      setDismissedMap((prev) => {
        const next = { ...prev };
        if (status === 'unread') {
          delete next[id];
        } else {
          next[id] = status;
        }
        return next;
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
  }, []);

  const handleTagBadgeClick = useCallback(
    (tag: TaxonomyTag) => {
      handleFilterChange({
        ...request.filters,
        tag: request.filters.tag === tag ? null : tag,
      });
    },
    [request.filters, handleFilterChange],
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
    request.filters.tag !== null ||
    request.filters.length !== 'any' ||
    request.filters.era !== 'any';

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
              filters={request.filters}
              onChange={handleFilterChange}
              onReroll={handleReroll}
              onLucky={() => void handleLucky()}
              isLoading={isLoading}
              isLuckyLoading={isLuckyLoading}
              disabled={isLoading}
            />

            {isLoading ? (
              <Grid columns={{ initial: '1', sm: '2', md: '3' }} gap="4">
                {Array.from({ length: request.filters.count }).map((_, idx) => (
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
                      <Flex gap="2" mt="2">
                        <Skeleton width="100%" height="28px" />
                        <Skeleton width="100%" height="28px" />
                        <Skeleton width="64px" height="28px" />
                      </Flex>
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
                      : 'Your pool is empty or all eligible articles are currently on 7-day cooldown. Manage feeds and run ingestion from Admin.'}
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
                      dismissedAs={dismissedMap[article.id]}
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
