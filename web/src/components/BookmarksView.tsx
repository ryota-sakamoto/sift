import { Button, Card, Flex, Grid, Heading, Skeleton, Text } from '@radix-ui/themes';
import type { ArticleStatus } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { Bookmark } from 'lucide-react';
import { ArticleCard } from './ArticleCard';

interface BookmarksViewProps {
  articles: Article[];
  isLoading: boolean;
  updatingIds: Set<string>;
  onStatusChange: (id: string, status: ArticleStatus) => void;
  onBackToDiscover: () => void;
}

export function BookmarksView({
  articles,
  isLoading,
  updatingIds,
  onStatusChange,
  onBackToDiscover,
}: BookmarksViewProps) {
  if (isLoading) {
    return (
      <Grid columns={{ initial: '1', sm: '2', md: '3' }} gap="4">
        {[0, 1, 2].map((idx) => (
          <Card key={idx} size="2">
            <Flex direction="column" gap="3">
              <Skeleton width="40%" height="14px" />
              <Skeleton width="90%" height="22px" />
              <Skeleton width="100%" height="16px" />
              <Skeleton width="75%" height="16px" />
              <Skeleton width="100%" height="28px" mt="2" />
            </Flex>
          </Card>
        ))}
      </Grid>
    );
  }

  if (articles.length === 0) {
    return (
      <Card size="4" variant="surface" className="sift-empty-state">
        <Flex direction="column" align="center" gap="3" py="6" style={{ textAlign: 'center' }}>
          <Bookmark size={22} strokeWidth={1.75} color="var(--gray-9)" />
          <Heading as="h2" size="4">
            No bookmarks yet
          </Heading>
          <Text size="2" color="gray" style={{ maxWidth: 360 }}>
            Save articles you want to revisit later and they&apos;ll appear here.
          </Text>
          <Button
            type="button"
            size="2"
            variant="solid"
            highContrast
            mt="2"
            onClick={onBackToDiscover}
          >
            Back to Discover
          </Button>
        </Flex>
      </Card>
    );
  }

  return (
    <Flex direction="column" gap="4" aria-label="Bookmarked articles">
      <Heading
        as="h1"
        size="2"
        color="gray"
        style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}
      >
        Saved Bookmarks
      </Heading>
      <Grid columns={{ initial: '1', sm: '2', md: '3' }} gap="4">
        {articles.map((article) => (
          <ArticleCard
            key={article.id}
            article={article}
            mode="bookmark"
            isUpdating={updatingIds.has(article.id)}
            onStatusChange={onStatusChange}
          />
        ))}
      </Grid>
    </Flex>
  );
}
