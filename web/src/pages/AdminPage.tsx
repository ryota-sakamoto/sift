import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Container,
  Flex,
  Grid,
  Heading,
  Link as RadixLink,
  Separator,
  Skeleton,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  FIXED_TAXONOMY,
  MAX_TAGS_PER_ARTICLE,
  TAXONOMY_LABELS,
  type TaxonomyTag,
} from '@shared/taxonomy';
import type { AdminSourcesStats, BackfillSummary, FeedSource, IngestSummary } from '@shared/types';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Fragment, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import useSWR from 'swr';
import {
  addSource,
  ApiError,
  fetchSources,
  saveSources,
  triggerBackfill,
  triggerIngest,
} from '../api';
import { TopBar } from '../components/TopBar';

const EMPTY_SOURCES: FeedSource[] = [];
const EMPTY_STATS: AdminSourcesStats = {
  totalFeeds: 0,
  totalArticles: 0,
  articleCountBySource: {},
};
const FEEDS_PER_PAGE = 10;

function toggleTagInList(list: TaxonomyTag[], tag: TaxonomyTag): TaxonomyTag[] {
  if (list.includes(tag)) {
    return list.filter((t) => t !== tag);
  }
  if (list.length >= MAX_TAGS_PER_ARTICLE) {
    return list;
  }
  return [...list, tag];
}

export function AdminPage() {
  const {
    data,
    error: loadError,
    isLoading: isLoadingSources,
    mutate,
  } = useSWR('/api/admin/sources', () => fetchSources());

  const sources = data?.sources ?? EMPTY_SOURCES;
  const stats = data?.stats ?? EMPTY_STATS;

  const [isSaving, setIsSaving] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newTags, setNewTags] = useState<TaxonomyTag[]>([]);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);
  const [suggestedUrl, setSuggestedUrl] = useState<string | null>(null);

  const [editingUrl, setEditingUrl] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editTags, setEditTags] = useState<TaxonomyTag[]>([]);
  const [feedUpdatedNotice, setFeedUpdatedNotice] = useState<string | null>(null);

  const [feedSearch, setFeedSearch] = useState('');
  const [feedTagFilter, setFeedTagFilter] = useState<TaxonomyTag | null>(null);
  const [feedPage, setFeedPage] = useState(1);

  const [maxNewPerRun, setMaxNewPerRun] = useState('50');
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestResult, setIngestResult] = useState<IngestSummary | null>(null);

  const [isBackfilling, setIsBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<BackfillSummary | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const errorMessage = actionError ?? (loadError instanceof Error ? loadError.message : null);

  const handleAddSource = async (event: FormEvent) => {
    event.preventDefault();
    setActionError(null);
    setAddedNotice(null);
    setSuggestedUrl(null);

    const trimmedName = newName.trim();
    const trimmedUrl = newUrl.trim();

    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setActionError('Feed URL must start with http:// or https://.');
      return;
    }

    setIsSaving(true);
    try {
      const result = await addSource({
        ...(trimmedName ? { name: trimmedName } : {}),
        url: trimmedUrl,
        ...(newTags.length > 0 ? { tags: newTags } : {}),
      });
      await mutate(
        (prev) => ({
          sources: result.sources,
          stats: {
            ...(prev?.stats ?? EMPTY_STATS),
            totalFeeds: result.sources.length,
          },
        }),
        { revalidate: false },
      );
      setNewName('');
      setNewUrl('');
      setNewTags([]);
      const latest = result.validation.sampleTitle
        ? ` (latest: "${result.validation.sampleTitle}")`
        : '';
      setAddedNotice(
        `Added "${result.source.name}" — verified ${result.validation.itemCount} feed items${latest}.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.suggestedUrl) {
        setSuggestedUrl(err.suggestedUrl);
      }
      setActionError(
        err instanceof Error ? err.message : 'Failed to validate and save feed source',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = (source: FeedSource) => {
    setActionError(null);
    setFeedUpdatedNotice(null);
    setEditingUrl(source.url);
    setEditName(source.name);
    setEditTags(source.tags ? [...source.tags] : []);
  };

  const cancelEditing = () => {
    setEditingUrl(null);
    setEditName('');
    setEditTags([]);
  };

  const handleSaveEdit = async (urlToUpdate: string) => {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setActionError('Feed name cannot be empty.');
      return;
    }

    setActionError(null);
    setFeedUpdatedNotice(null);
    const nextSources = sources.map((s) => {
      if (s.url !== urlToUpdate) return s;
      return editTags.length > 0
        ? { name: trimmedName, url: s.url, tags: editTags }
        : { name: trimmedName, url: s.url };
    });

    setIsSaving(true);
    try {
      const saved = await saveSources(nextSources);
      await mutate(
        (prev) => ({
          sources: saved.sources,
          stats: prev?.stats ?? { ...EMPTY_STATS, totalFeeds: saved.sources.length },
        }),
        { revalidate: false },
      );
      setEditingUrl(null);
      setFeedUpdatedNotice(
        `Updated "${trimmedName}". Run "Re-tag & Rebuild Pools" above if you want updated tags applied to existing articles.`,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update feed');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSource = async (urlToRemove: string) => {
    setActionError(null);
    setFeedUpdatedNotice(null);
    const nextSources = sources.filter((s) => s.url !== urlToRemove);
    setIsSaving(true);
    try {
      const saved = await saveSources(nextSources);
      await mutate(
        (prev) => ({
          sources: saved.sources,
          stats: {
            ...(prev?.stats ?? EMPTY_STATS),
            totalFeeds: saved.sources.length,
          },
        }),
        { revalidate: false },
      );
      if (editingUrl === urlToRemove) {
        cancelEditing();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove feed source');
    } finally {
      setIsSaving(false);
    }
  };

  const handleIngest = async () => {
    setIsIngesting(true);
    setActionError(null);
    setIngestResult(null);

    const parsedLimit = Number.parseInt(maxNewPerRun, 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined;

    try {
      const result = await triggerIngest(limit);
      setIngestResult(result);
      await mutate();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Ingestion failed');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleBackfill = async () => {
    setIsBackfilling(true);
    setActionError(null);
    setBackfillResult(null);

    try {
      const result = await triggerBackfill();
      setBackfillResult(result);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Backfill failed');
    } finally {
      setIsBackfilling(false);
    }
  };

  const normalizedSearch = feedSearch.trim().toLowerCase();
  const filteredSources = sources.filter((source) => {
    if (feedTagFilter && !(source.tags ?? []).includes(feedTagFilter)) {
      return false;
    }
    if (normalizedSearch) {
      const matchesName = source.name.toLowerCase().includes(normalizedSearch);
      const matchesUrl = source.url.toLowerCase().includes(normalizedSearch);
      if (!matchesName && !matchesUrl) {
        return false;
      }
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredSources.length / FEEDS_PER_PAGE));
  const safePage = Math.min(feedPage, totalPages);
  const pageStartIdx = (safePage - 1) * FEEDS_PER_PAGE;
  const paginatedSources = filteredSources.slice(pageStartIdx, pageStartIdx + FEEDS_PER_PAGE);
  const hasFeedFilters = normalizedSearch.length > 0 || feedTagFilter !== null;

  return (
    <Box minHeight="100vh">
      <TopBar />

      <Container asChild size="3" px={{ initial: '4', sm: '6' }} py={{ initial: '5', sm: '6' }}>
        <main>
          <Flex direction="column" gap="5">
            <Flex align="center" justify="between" gap="3" wrap="wrap">
              <Box>
                <Heading as="h1" size="5">
                  Admin
                </Heading>
                <Text size="2" color="gray">
                  Manage RSS/Atom feeds and run ingestion or pool rebuilds.
                </Text>
              </Box>
              <Button asChild size="2" variant="outline">
                <Link to="/">Back to Discover</Link>
              </Button>
            </Flex>

            {errorMessage && (
              <Callout.Root color="red" role="alert">
                <Callout.Icon>
                  <AlertCircle size={16} />
                </Callout.Icon>
                <Flex
                  align="center"
                  justify="between"
                  gap="3"
                  wrap="wrap"
                  style={{ width: '100%' }}
                >
                  <Callout.Text>{errorMessage}</Callout.Text>
                  <Flex align="center" gap="2">
                    {suggestedUrl && (
                      <Button
                        type="button"
                        size="1"
                        variant="soft"
                        color="red"
                        onClick={() => {
                          setNewUrl(suggestedUrl);
                          setSuggestedUrl(null);
                          setActionError(null);
                        }}
                      >
                        Use discovered URL
                      </Button>
                    )}
                    {actionError && (
                      <Button
                        type="button"
                        size="1"
                        variant="ghost"
                        color="red"
                        onClick={() => {
                          setActionError(null);
                          setSuggestedUrl(null);
                        }}
                      >
                        Dismiss
                      </Button>
                    )}
                  </Flex>
                </Flex>
              </Callout.Root>
            )}

            {/* Ingestion & Maintenance */}
            <Card size="3" variant="surface">
              <Flex direction="column" gap="3">
                <Box>
                  <Heading as="h2" size="3">
                    Ingestion &amp; Pools
                  </Heading>
                  <Text size="2" color="gray">
                    Fetch new items from configured feeds or re-derive tags and rebuild KV pools
                    from saved excerpts.
                  </Text>
                </Box>

                <Flex align="center" gap="3" wrap="wrap" pt="1">
                  <Flex align="center" gap="2">
                    <Text as="label" htmlFor="max-new-input" size="2" color="gray">
                      Max new
                    </Text>
                    <TextField.Root
                      id="max-new-input"
                      type="number"
                      min={1}
                      max={200}
                      value={maxNewPerRun}
                      onChange={(e) => setMaxNewPerRun(e.target.value)}
                      style={{ width: 84 }}
                    />
                  </Flex>

                  <Button
                    type="button"
                    size="2"
                    variant="solid"
                    highContrast
                    onClick={() => void handleIngest()}
                    disabled={isIngesting || isBackfilling}
                  >
                    <Download size={14} />
                    {isIngesting ? 'Ingesting…' : 'Run Ingest'}
                  </Button>

                  <Button
                    type="button"
                    size="2"
                    variant="outline"
                    onClick={() => void handleBackfill()}
                    disabled={isIngesting || isBackfilling}
                  >
                    <RefreshCw size={14} className={isBackfilling ? 'sift-spin' : undefined} />
                    {isBackfilling ? 'Rebuilding…' : 'Re-tag & Rebuild Pools'}
                  </Button>
                </Flex>

                {ingestResult && (
                  <Callout.Root color="green" size="1">
                    <Callout.Icon>
                      <CheckCircle2 size={15} />
                    </Callout.Icon>
                    <Flex direction="column" gap="1">
                      <Callout.Text>
                        Ingest complete: {ingestResult.newArticlesAdded} added,{' '}
                        {ingestResult.skippedExisting} existing skipped (
                        {ingestResult.itemsDiscovered} items across {ingestResult.sourcesProcessed}{' '}
                        feeds).
                      </Callout.Text>
                      {ingestResult.errors.length > 0 && (
                        <Box asChild pl="4" m="0">
                          <ul>
                            {ingestResult.errors.map((err, idx) => (
                              <li key={idx}>
                                <Text size="1" color="red">
                                  {err}
                                </Text>
                              </li>
                            ))}
                          </ul>
                        </Box>
                      )}
                    </Flex>
                  </Callout.Root>
                )}

                {backfillResult && (
                  <Callout.Root color="gray" size="1">
                    <Callout.Icon>
                      <CheckCircle2 size={15} />
                    </Callout.Icon>
                    <Callout.Text>
                      Backfill complete: scanned {backfillResult.scanned}, updated{' '}
                      {backfillResult.updated}, pools rebuilt.
                    </Callout.Text>
                  </Callout.Root>
                )}
              </Flex>
            </Card>

            {/* Add Feed Form */}
            <Card size="3" variant="surface">
              <Heading as="h2" size="3" mb="3">
                Add RSS / Atom Feed
              </Heading>
              <form onSubmit={(e) => void handleAddSource(e)}>
                <Flex direction="column" gap="3">
                  <Grid columns={{ initial: '1', sm: '2' }} gap="3">
                    <Flex direction="column" gap="1">
                      <Text as="label" htmlFor="feed-url" size="1" weight="medium" color="gray">
                        Feed URL
                      </Text>
                      <TextField.Root
                        id="feed-url"
                        type="url"
                        placeholder="https://example.com/feed.xml"
                        value={newUrl}
                        onChange={(e) => setNewUrl(e.target.value)}
                        disabled={isSaving}
                      />
                    </Flex>
                    <Flex direction="column" gap="1">
                      <Text as="label" htmlFor="feed-name" size="1" weight="medium" color="gray">
                        Display Name (optional)
                      </Text>
                      <TextField.Root
                        id="feed-name"
                        type="text"
                        placeholder="Auto-detected from feed title"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        disabled={isSaving}
                      />
                    </Flex>
                  </Grid>

                  <Flex direction="column" gap="2">
                    <Text size="1" weight="medium" color="gray">
                      Fallback Tags (optional, up to 3)
                    </Text>
                    <Flex gap="1" wrap="wrap">
                      {FIXED_TAXONOMY.map((tag) => {
                        const selected = newTags.includes(tag);
                        const maxedOut = !selected && newTags.length >= MAX_TAGS_PER_ARTICLE;
                        return (
                          <Button
                            key={tag}
                            type="button"
                            size="1"
                            radius="full"
                            disabled={isSaving || maxedOut}
                            variant={selected ? 'solid' : 'soft'}
                            highContrast={selected}
                            onClick={() => setNewTags((prev) => toggleTagInList(prev, tag))}
                          >
                            {TAXONOMY_LABELS[tag]}
                          </Button>
                        );
                      })}
                    </Flex>
                  </Flex>

                  <Box pt="1">
                    <Button type="submit" size="2" variant="solid" highContrast disabled={isSaving}>
                      <Plus size={14} />
                      {isSaving ? 'Validating & adding…' : 'Validate & Add Feed'}
                    </Button>
                  </Box>

                  {addedNotice && (
                    <Callout.Root color="green" size="1">
                      <Callout.Icon>
                        <CheckCircle2 size={15} />
                      </Callout.Icon>
                      <Callout.Text>{addedNotice}</Callout.Text>
                    </Callout.Root>
                  )}
                </Flex>
              </form>
            </Card>

            {/* Configured Feeds List */}
            <Card size="3" variant="surface">
              <Flex align="center" justify="between" gap="2" wrap="wrap" mb="3">
                <Heading as="h2" size="3">
                  Configured Feeds
                </Heading>
                <Flex align="center" gap="2">
                  <Badge size="1" variant="soft">
                    {sources.length} {sources.length === 1 ? 'feed' : 'feeds'}
                  </Badge>
                  <Badge size="1" variant="outline">
                    {stats.totalArticles} {stats.totalArticles === 1 ? 'article' : 'articles'}
                  </Badge>
                </Flex>
              </Flex>

              {feedUpdatedNotice && (
                <Box mb="3">
                  <Callout.Root color="green" size="1">
                    <Callout.Icon>
                      <CheckCircle2 size={15} />
                    </Callout.Icon>
                    <Flex align="center" justify="between" gap="3" style={{ width: '100%' }}>
                      <Callout.Text>{feedUpdatedNotice}</Callout.Text>
                      <Button
                        type="button"
                        size="1"
                        variant="ghost"
                        color="green"
                        onClick={() => setFeedUpdatedNotice(null)}
                      >
                        Dismiss
                      </Button>
                    </Flex>
                  </Callout.Root>
                </Box>
              )}

              {isLoadingSources ? (
                <Flex direction="column" gap="3">
                  {[0, 1, 2].map((idx) => (
                    <Skeleton key={idx} width="100%" height="44px" />
                  ))}
                </Flex>
              ) : sources.length === 0 ? (
                <Flex direction="column" align="center" gap="2" py="6">
                  <Rss size={20} color="var(--gray-9)" />
                  <Text size="2" color="gray">
                    No feeds configured yet. Add an RSS or Atom URL above to get started.
                  </Text>
                </Flex>
              ) : (
                <Flex direction="column" gap="3">
                  {/* Search & Tag Filters */}
                  <Flex direction="column" gap="2">
                    <Flex align="center" gap="2" wrap="wrap">
                      <TextField.Root
                        aria-label="Filter configured feeds"
                        placeholder="Search feeds by name or URL…"
                        value={feedSearch}
                        onChange={(e) => {
                          setFeedSearch(e.target.value);
                          setFeedPage(1);
                        }}
                        style={{ flex: 1, minWidth: 220 }}
                      >
                        <TextField.Slot>
                          <Search size={14} />
                        </TextField.Slot>
                      </TextField.Root>
                      {hasFeedFilters && (
                        <Button
                          type="button"
                          size="2"
                          variant="soft"
                          onClick={() => {
                            setFeedSearch('');
                            setFeedTagFilter(null);
                            setFeedPage(1);
                          }}
                        >
                          <X size={13} />
                          Clear
                        </Button>
                      )}
                    </Flex>

                    <Flex align="center" gap="1" wrap="wrap">
                      <Button
                        type="button"
                        size="1"
                        radius="full"
                        variant={feedTagFilter === null ? 'solid' : 'soft'}
                        highContrast={feedTagFilter === null}
                        onClick={() => {
                          setFeedTagFilter(null);
                          setFeedPage(1);
                        }}
                      >
                        All
                      </Button>
                      {FIXED_TAXONOMY.map((tag) => {
                        const active = feedTagFilter === tag;
                        return (
                          <Button
                            key={tag}
                            type="button"
                            size="1"
                            radius="full"
                            variant={active ? 'solid' : 'soft'}
                            highContrast={active}
                            onClick={() => {
                              setFeedTagFilter(active ? null : tag);
                              setFeedPage(1);
                            }}
                          >
                            {TAXONOMY_LABELS[tag]}
                          </Button>
                        );
                      })}
                    </Flex>
                  </Flex>

                  <Separator size="4" />

                  {filteredSources.length === 0 ? (
                    <Flex direction="column" align="center" gap="2" py="5">
                      <Text size="2" color="gray">
                        No configured feeds match the current filter.
                      </Text>
                    </Flex>
                  ) : (
                    <>
                      <Flex direction="column">
                        {paginatedSources.map((source, idx) => {
                          const isEditing = editingUrl === source.url;
                          const articleCount = stats.articleCountBySource[source.name] ?? 0;

                          return (
                            <Fragment key={source.url}>
                              {idx > 0 && <Separator size="4" />}
                              {isEditing ? (
                                <Flex direction="column" gap="3" py="3">
                                  <Flex direction="column" gap="1">
                                    <Text size="1" weight="medium" color="gray">
                                      Display Name
                                    </Text>
                                    <TextField.Root
                                      value={editName}
                                      onChange={(e) => setEditName(e.target.value)}
                                      disabled={isSaving}
                                    />
                                  </Flex>

                                  <Flex direction="column" gap="2">
                                    <Text size="1" weight="medium" color="gray">
                                      Fallback Tags (up to 3)
                                    </Text>
                                    <Flex gap="1" wrap="wrap">
                                      {FIXED_TAXONOMY.map((tag) => {
                                        const selected = editTags.includes(tag);
                                        const maxedOut =
                                          !selected && editTags.length >= MAX_TAGS_PER_ARTICLE;
                                        return (
                                          <Button
                                            key={tag}
                                            type="button"
                                            size="1"
                                            radius="full"
                                            disabled={isSaving || maxedOut}
                                            variant={selected ? 'solid' : 'soft'}
                                            highContrast={selected}
                                            onClick={() =>
                                              setEditTags((prev) => toggleTagInList(prev, tag))
                                            }
                                          >
                                            {TAXONOMY_LABELS[tag]}
                                          </Button>
                                        );
                                      })}
                                    </Flex>
                                  </Flex>

                                  <Flex align="center" gap="2">
                                    <Button
                                      type="button"
                                      size="1"
                                      variant="solid"
                                      highContrast
                                      disabled={isSaving}
                                      onClick={() => void handleSaveEdit(source.url)}
                                    >
                                      <Check size={13} />
                                      {isSaving ? 'Saving…' : 'Save'}
                                    </Button>
                                    <Button
                                      type="button"
                                      size="1"
                                      variant="outline"
                                      disabled={isSaving}
                                      onClick={cancelEditing}
                                    >
                                      <X size={13} />
                                      Cancel
                                    </Button>
                                  </Flex>
                                </Flex>
                              ) : (
                                <Flex align="center" justify="between" gap="3" py="3" wrap="wrap">
                                  <Flex direction="column" gap="1" style={{ minWidth: 0, flex: 1 }}>
                                    <Flex align="center" gap="2" wrap="wrap">
                                      <Text size="2" weight="medium">
                                        {source.name}
                                      </Text>
                                      <Badge size="1" variant="outline" color="gray">
                                        {articleCount} {articleCount === 1 ? 'article' : 'articles'}
                                      </Badge>
                                      {source.tags?.map((tag) => (
                                        <Badge
                                          key={tag}
                                          size="1"
                                          variant="soft"
                                          style={{ fontFamily: 'var(--code-font-family)' }}
                                        >
                                          #{tag}
                                        </Badge>
                                      ))}
                                    </Flex>
                                    <RadixLink
                                      href={source.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      size="1"
                                      color="gray"
                                      style={{
                                        fontFamily: 'var(--code-font-family)',
                                        wordBreak: 'break-all',
                                      }}
                                    >
                                      {source.url}{' '}
                                      <ArrowUpRight
                                        size={12}
                                        style={{ display: 'inline', verticalAlign: '-1px' }}
                                      />
                                    </RadixLink>
                                  </Flex>

                                  <Flex align="center" gap="2">
                                    <Button
                                      type="button"
                                      size="1"
                                      variant="outline"
                                      disabled={isSaving}
                                      onClick={() => startEditing(source)}
                                      title={`Edit ${source.name}`}
                                    >
                                      <Pencil size={13} />
                                      Edit
                                    </Button>
                                    <Button
                                      type="button"
                                      size="1"
                                      variant="outline"
                                      color="red"
                                      disabled={isSaving}
                                      onClick={() => void handleRemoveSource(source.url)}
                                      title={`Remove ${source.name}`}
                                    >
                                      <Trash2 size={13} />
                                      Remove
                                    </Button>
                                  </Flex>
                                </Flex>
                              )}
                            </Fragment>
                          );
                        })}
                      </Flex>

                      {/* Pagination Footer */}
                      {totalPages > 1 && (
                        <>
                          <Separator size="4" />
                          <Flex align="center" justify="between" gap="3" wrap="wrap" pt="1">
                            <Text size="1" color="gray">
                              Showing {pageStartIdx + 1}–
                              {Math.min(pageStartIdx + FEEDS_PER_PAGE, filteredSources.length)} of{' '}
                              {filteredSources.length}
                            </Text>

                            <Flex align="center" gap="2">
                              <Button
                                type="button"
                                size="1"
                                variant="outline"
                                disabled={safePage <= 1}
                                onClick={() => setFeedPage((p) => Math.max(1, p - 1))}
                              >
                                <ChevronLeft size={14} />
                                Previous
                              </Button>
                              <Text
                                size="1"
                                color="gray"
                                style={{ fontVariantNumeric: 'tabular-nums' }}
                              >
                                Page {safePage} / {totalPages}
                              </Text>
                              <Button
                                type="button"
                                size="1"
                                variant="outline"
                                disabled={safePage >= totalPages}
                                onClick={() => setFeedPage((p) => Math.min(totalPages, p + 1))}
                              >
                                Next
                                <ChevronRight size={14} />
                              </Button>
                            </Flex>
                          </Flex>
                        </>
                      )}
                    </>
                  )}
                </Flex>
              )}
            </Card>
          </Flex>
        </main>
      </Container>
    </Box>
  );
}
