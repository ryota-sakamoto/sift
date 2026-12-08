import { Badge, Box, Button, Card, Flex, Heading, Link, Separator, Text } from '@radix-ui/themes';
import type { ArticleStatus, TaxonomyTag } from '@shared/taxonomy';
import type { Article } from '@shared/types';
import { ArrowUpRight, Bookmark, Check, Clock, EyeOff, RotateCcw } from 'lucide-react';

interface ArticleCardProps {
  article: Article;
  dismissedAs?: Exclude<ArticleStatus, 'unread'>;
  isUpdating?: boolean;
  onStatusChange: (id: string, status: ArticleStatus) => void;
  onTagClick?: (tag: TaxonomyTag) => void;
  mode?: 'discover' | 'bookmark';
}

const DISMISSED_COPY: Record<Exclude<ArticleStatus, 'unread'>, string> = {
  bookmarked: 'Saved to Bookmarks',
  done: 'Marked as done',
  muted: 'Muted from future rolls',
};

function formatYearMonth(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function ArticleCard({
  article,
  dismissedAs,
  isUpdating = false,
  onStatusChange,
  onTagClick,
  mode = 'discover',
}: ArticleCardProps) {
  if (mode === 'discover' && dismissedAs) {
    return (
      <Card size="2" variant="ghost" className="sift-card-dismissed">
        <Flex direction="column" align="center" gap="3" p="4" style={{ textAlign: 'center' }}>
          <Text size="2" weight="medium" color="gray">
            {DISMISSED_COPY[dismissedAs]}
          </Text>
          <Text size="1" color="gray" truncate style={{ maxWidth: '100%' }}>
            {article.title}
          </Text>
          <Button
            type="button"
            size="1"
            variant="outline"
            disabled={isUpdating}
            onClick={() => onStatusChange(article.id, 'unread')}
          >
            <RotateCcw size={13} />
            Undo
          </Button>
        </Flex>
      </Card>
    );
  }

  return (
    <Card size="2" variant="surface" className="sift-card">
      <Flex direction="column" justify="between" gap="4" style={{ height: '100%' }}>
        <Box>
          {/* Source, YYYY-MM, Reading Time */}
          <Flex align="center" justify="between" gap="2" mb="2">
            <Flex align="center" gap="1" style={{ minWidth: 0 }}>
              <Text size="1" weight="medium" color="gray" truncate>
                {article.sourceName}
              </Text>
              <Text size="1" color="gray" aria-hidden="true">
                ·
              </Text>
              <Text
                size="1"
                color="gray"
                asChild
                style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
              >
                <time dateTime={article.publishedAt}>{formatYearMonth(article.publishedAt)}</time>
              </Text>
            </Flex>

            <Badge size="1" variant="soft" radius="full" style={{ flexShrink: 0 }}>
              <Clock size={11} strokeWidth={2} />
              {article.readingTimeMin}m
            </Badge>
          </Flex>

          {/* Clickable Title */}
          <Heading as="h2" size="4" weight="bold" mb="2" style={{ lineHeight: 1.35 }}>
            <Link
              href={article.url}
              target="_blank"
              rel="noopener noreferrer"
              highContrast
              underline="hover"
            >
              {article.title}{' '}
              <ArrowUpRight
                size={15}
                style={{ display: 'inline', verticalAlign: '-2px', opacity: 0.6 }}
              />
            </Link>
          </Heading>

          {/* Concise Excerpt Snippet */}
          <Text as="p" size="2" color="gray" style={{ lineHeight: 1.6 }}>
            {article.summaryOneLiner}
          </Text>
        </Box>

        <Flex direction="column" gap="3">
          {/* Fixed Taxonomy Tags */}
          {article.tags.length > 0 && (
            <Flex align="center" gap="1" wrap="wrap">
              {article.tags.map((tag) =>
                onTagClick ? (
                  <Button
                    key={tag}
                    type="button"
                    size="1"
                    variant="soft"
                    onClick={() => onTagClick(tag)}
                    title={`Filter by #${tag}`}
                    style={{ fontFamily: 'var(--code-font-family)', height: 22, paddingInline: 8 }}
                  >
                    #{tag}
                  </Button>
                ) : (
                  <Badge
                    key={tag}
                    size="1"
                    variant="soft"
                    style={{ fontFamily: 'var(--code-font-family)' }}
                  >
                    #{tag}
                  </Badge>
                ),
              )}
            </Flex>
          )}

          <Separator size="4" />

          {/* Action Buttons */}
          <Flex align="center" gap="2">
            {mode === 'discover' ? (
              <>
                <Button
                  type="button"
                  size="1"
                  variant="outline"
                  color="amber"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(article.id, 'bookmarked')}
                  style={{ flex: 1 }}
                >
                  <Bookmark size={13} strokeWidth={2} />
                  Bookmark
                </Button>
                <Button
                  type="button"
                  size="1"
                  variant="outline"
                  color="green"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(article.id, 'done')}
                  style={{ flex: 1 }}
                >
                  <Check size={13} strokeWidth={2} />
                  Done
                </Button>
                <Button
                  type="button"
                  size="1"
                  variant="outline"
                  color="gray"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(article.id, 'muted')}
                  title="Mute this article permanently"
                >
                  <EyeOff size={13} strokeWidth={2} />
                  Mute
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  size="1"
                  variant="outline"
                  color="green"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(article.id, 'done')}
                  style={{ flex: 1 }}
                >
                  <Check size={13} strokeWidth={2} />
                  Mark Done
                </Button>
                <Button
                  type="button"
                  size="1"
                  variant="outline"
                  color="gray"
                  disabled={isUpdating}
                  onClick={() => onStatusChange(article.id, 'unread')}
                  style={{ flex: 1 }}
                >
                  <RotateCcw size={13} strokeWidth={2} />
                  Return to Pool
                </Button>
              </>
            )}
          </Flex>
        </Flex>
      </Flex>
    </Card>
  );
}
