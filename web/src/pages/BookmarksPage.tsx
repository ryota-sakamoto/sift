import { Box, Button, Callout, Container, Flex } from '@radix-ui/themes';
import type { ArticleStatus } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { AlertCircle } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import useSWR from 'swr';
import { fetchBookmarks, updateArticleStatus } from '../api';
import { BookmarksView } from '../components/BookmarksView';
import { TopBar } from '../components/TopBar';

const EMPTY_ARTICLES: Article[] = [];

export function BookmarksPage() {
  const navigate = useNavigate();
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    data,
    error: fetchError,
    isLoading,
    mutate,
  } = useSWR('/api/bookmarks', () => fetchBookmarks());

  const bookmarks = data?.articles ?? EMPTY_ARTICLES;
  const errorMessage = actionError ?? (fetchError instanceof Error ? fetchError.message : null);

  const handleStatusChange = useCallback(
    async (id: string, status: ArticleStatus) => {
      setUpdatingIds((prev) => new Set(prev).add(id));
      setActionError(null);

      try {
        await updateArticleStatus(id, status);
        if (status !== 'bookmarked') {
          await mutate(
            (prev) => (prev ? { articles: prev.articles.filter((a) => a.id !== id) } : prev),
            { revalidate: false },
          );
        }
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
    [mutate],
  );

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

            <BookmarksView
              articles={bookmarks}
              isLoading={isLoading}
              updatingIds={updatingIds}
              onStatusChange={handleStatusChange}
              onBackToDiscover={() => void navigate('/')}
            />
          </Flex>
        </main>
      </Container>
    </Box>
  );
}
