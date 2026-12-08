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
import type { BackfillSummary, FeedSource, IngestSummary } from '@shared/types';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Plus,
  RefreshCw,
  Rss,
  Trash2,
} from 'lucide-react';
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  addSource,
  ApiError,
  fetchSources,
  saveSources,
  triggerBackfill,
  triggerIngest,
} from '../api';
import { TopBar } from '../components/TopBar';

export function AdminPage() {
  const [sources, setSources] = useState<FeedSource[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newTags, setNewTags] = useState<TaxonomyTag[]>([]);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);
  const [suggestedUrl, setSuggestedUrl] = useState<string | null>(null);

  const [maxNewPerRun, setMaxNewPerRun] = useState('50');
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestResult, setIngestResult] = useState<IngestSummary | null>(null);

  const [isBackfilling, setIsBackfilling] = useState(false);
  const [backfillResult, setBackfillResult] = useState<BackfillSummary | null>(null);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        const data = await fetchSources(controller.signal);
        setSources(data.sources);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Failed to load feed sources');
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingSources(false);
        }
      }
    })();

    return () => controller.abort();
  }, []);

  const toggleNewTag = (tag: TaxonomyTag) => {
    setNewTags((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((t) => t !== tag);
      }
      if (prev.length >= MAX_TAGS_PER_ARTICLE) {
        return prev;
      }
      return [...prev, tag];
    });
  };

  const handleAddSource = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setAddedNotice(null);
    setSuggestedUrl(null);

    const trimmedName = newName.trim();
    const trimmedUrl = newUrl.trim();

    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setError('Feed URL must start with http:// or https://.');
      return;
    }

    setIsSaving(true);
    try {
      const result = await addSource({
        ...(trimmedName ? { name: trimmedName } : {}),
        url: trimmedUrl,
        ...(newTags.length > 0 ? { tags: newTags } : {}),
      });
      setSources(result.sources);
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
      setError(err instanceof Error ? err.message : 'Failed to validate and save feed source');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveSource = async (urlToRemove: string) => {
    setError(null);
    const nextSources = sources.filter((s) => s.url !== urlToRemove);
    setIsSaving(true);
    try {
      const saved = await saveSources(nextSources);
      setSources(saved.sources);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove feed source');
    } finally {
      setIsSaving(false);
    }
  };

  const handleIngest = async () => {
    setIsIngesting(true);
    setError(null);
    setIngestResult(null);

    const parsedLimit = Number.parseInt(maxNewPerRun, 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined;

    try {
      const result = await triggerIngest(limit);
      setIngestResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ingestion failed');
    } finally {
      setIsIngesting(false);
    }
  };

  const handleBackfill = async () => {
    setIsBackfilling(true);
    setError(null);
    setBackfillResult(null);

    try {
      const result = await triggerBackfill();
      setBackfillResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backfill failed');
    } finally {
      setIsBackfilling(false);
    }
  };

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

            {error && (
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
                  <Callout.Text>{error}</Callout.Text>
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
                          setError(null);
                        }}
                      >
                        Use discovered URL
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="1"
                      variant="ghost"
                      color="red"
                      onClick={() => {
                        setError(null);
                        setSuggestedUrl(null);
                      }}
                    >
                      Dismiss
                    </Button>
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
                            onClick={() => toggleNewTag(tag)}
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
              <Flex align="center" justify="between" mb="3">
                <Heading as="h2" size="3">
                  Configured Feeds
                </Heading>
                <Badge size="1" variant="soft">
                  {sources.length} feeds
                </Badge>
              </Flex>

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
                    No feeds configured yet.
                  </Text>
                </Flex>
              ) : (
                <Flex direction="column">
                  {sources.map((source, idx) => (
                    <Fragment key={source.url}>
                      {idx > 0 && <Separator size="4" />}
                      <Flex align="center" justify="between" gap="3" py="3" wrap="wrap">
                        <Flex direction="column" gap="1" style={{ minWidth: 0, flex: 1 }}>
                          <Flex align="center" gap="2" wrap="wrap">
                            <Text size="2" weight="medium">
                              {source.name}
                            </Text>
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
                    </Fragment>
                  ))}
                </Flex>
              )}
            </Card>
          </Flex>
        </main>
      </Container>
    </Box>
  );
}
