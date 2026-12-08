import { Box, Button, Callout, Container, Flex } from '@radix-ui/themes';
import type { ArticleStatus } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { AlertCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchBookmarks, updateArticleStatus } from '../api';
import { BookmarksView } from '../components/BookmarksView';
import { TopBar } from '../components/TopBar';

export function BookmarksPage() {
  const navigate = useNavigate();
  const [bookmarks, setBookmarks] = useState<Article[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingIds, setUpdatingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const data = await fetchBookmarks(controller.signal);
        setBookmarks(data.articles);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load bookmarks');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    })();

    return () => controller.abort();
  }, []);

  const handleStatusChange = useCallback(async (id: string, status: ArticleStatus) => {
    setUpdatingIds((prev) => new Set(prev).add(id));
    setError(null);

    try {
      await updateArticleStatus(id, status);
      if (status !== 'bookmarked') {
        setBookmarks((prev) => prev.filter((a) => a.id !== id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update article status');
    } finally {
      setUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, []);

  return (
    <Box minHeight="100vh">
      <TopBar />

      <Container asChild size="4" px={{ initial: '4', sm: '6' }} py={{ initial: '5', sm: '6' }}>
        <main>
          <Flex direction="column" gap="5">
            {error && (
              <Callout.Root color="red" role="alert">
                <Callout.Icon>
                  <AlertCircle size={16} />
                </Callout.Icon>
                <Flex align="center" justify="between" gap="3" style={{ width: '100%' }}>
                  <Callout.Text>{error}</Callout.Text>
                  <Button
                    type="button"
                    size="1"
                    variant="ghost"
                    color="red"
                    onClick={() => setError(null)}
                  >
                    Dismiss
                  </Button>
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
