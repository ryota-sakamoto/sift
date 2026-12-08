import {
  FIXED_TAXONOMY,
  MAX_TAGS_PER_ARTICLE,
  isTaxonomyTag,
  normalizeTaxonomyTags,
  type TaxonomyTag,
} from '../shared/taxonomy';

export { normalizeTaxonomyTags };

export interface TaggingInput {
  title: string;
  rawExcerpt: string;
  categories?: string[];
  sourceTags?: TaxonomyTag[];
}

export interface FeedTaggingSampleItem {
  title: string;
  excerpt?: string;
  categories?: string[];
}

export interface FeedTaggingInput {
  feedTitle?: string;
  feedUrl?: string;
  items: FeedTaggingSampleItem[];
}

/**
 * Pluggable feed-level tagger signature.
 * Uses deterministic keyword/category scoring today and accepts an async LLM implementation later.
 */
export type FeedTagger = (
  input: FeedTaggingInput,
) => readonly string[] | Promise<readonly string[]>;

const MAX_FEED_SAMPLE_ITEMS = 15;

const TAG_KEYWORDS: Record<TaxonomyTag, RegExp[]> = {
  linux: [
    /\blinux\b/i,
    /\bkernel\b/i,
    /\bebpf\b/i,
    /\bio_uring\b/i,
    /\bsyscall/i,
    /\bsystemd\b/i,
    /\bcgroups?\b/i,
    /\bposix\b/i,
    /\bunix\b/i,
    /\bfilesystem/i,
    /\bext4\b/i,
    /\bzfs\b/i,
    /\bstrace\b/i,
    /\bepoll\b/i,
  ],
  'distributed-systems': [
    /\bdistributed\b/i,
    /\bconsensus\b/i,
    /\braft\b/i,
    /\bpaxos\b/i,
    /\bcrdt/i,
    /\bquorum\b/i,
    /\breplication\b/i,
    /\bsharding\b/i,
    /\bpartition/i,
    /\beventual consistency\b/i,
    /\bkafka\b/i,
    /\bqueue/i,
    /\bconsistent hash/i,
  ],
  database: [
    /\bdatabase/i,
    /\bpostgres(?:ql)?\b/i,
    /\bmysql\b/i,
    /\bsqlite\b/i,
    /\bsql\b/i,
    /\bredis\b/i,
    /\brocks?db\b/i,
    /\blsm\b/i,
    /\bb-?tree\b/i,
    /\bmvcc\b/i,
    /\bwal\b/i,
    /\bquery planner\b/i,
    /\bduckdb\b/i,
    /\bclickhouse\b/i,
  ],
  networking: [
    /\bnetwork/i,
    /\btcp\b/i,
    /\budp\b/i,
    /\bquic\b/i,
    /\bhttp\/?[23]?\b/i,
    /\bdns\b/i,
    /\bbgp\b/i,
    /\btls\b/i,
    /\bwireguard\b/i,
    /\bvpn\b/i,
    /\bsocket/i,
    /\bipv[46]\b/i,
    /\bproxy\b/i,
    /\bload balanc/i,
  ],
  compilers: [
    /\bcompiler/i,
    /\bllvm\b/i,
    /\bjit\b/i,
    /\bparser\b/i,
    /\blexer\b/i,
    /\btype system\b/i,
    /\bgarbage collect/i,
    /\bwasm\b|\bwebassembly\b/i,
    /\bbytecode\b/i,
    /\bassembly\b/i,
    /\brustc\b/i,
    /\bast\b/i,
  ],
  security: [
    /\bsecurity\b/i,
    /\bcrypto(?:graphy)?\b/i,
    /\bvulnerabilit/i,
    /\bexploit/i,
    /\bauth(?:entication|orization)?\b/i,
    /\boauth\b/i,
    /\bjwt\b/i,
    /\bsandbox/i,
    /\bzero[- ]trust\b/i,
    /\bfuzz(?:ing|er)?\b/i,
    /\bcve-/i,
    /\bmemory safety\b/i,
  ],
  performance: [
    /\bperformance\b/i,
    /\bbenchmark/i,
    /\blatency\b/i,
    /\bthroughput\b/i,
    /\bprofil(?:ing|er)\b/i,
    /\bflamegraph/i,
    /\bsimd\b/i,
    /\bcache\b/i,
    /\bzero[- ]copy\b/i,
    /\boptimi[sz]/i,
    /\bmemory leak/i,
    /\btail latency\b/i,
  ],
  architecture: [
    /\barchitecture\b/i,
    /\bpostmortem\b/i,
    /\boutage\b/i,
    /\bincident\b/i,
    /\bsystem design\b/i,
    /\bmicroservice/i,
    /\bmonolith/i,
    /\breliabilit/i,
    /\bresilien/i,
    /\bmigration\b/i,
    /\btrade-?off/i,
  ],
  devops: [
    /\bdevops\b/i,
    /\bkubernetes\b|\bk8s\b/i,
    /\bdocker\b/i,
    /\bcontainer/i,
    /\bterraform\b/i,
    /\bci\/cd\b/i,
    /\bobservability\b/i,
    /\bprometheus\b/i,
    /\bopentelemetry\b/i,
    /\bdeploy(?:ment|ing)?\b/i,
    /\binfrastructure\b/i,
  ],
  'ai-systems': [
    /\bllm/i,
    /\binference\b/i,
    /\btransformer/i,
    /\bgpu\b|\bcuda\b/i,
    /\bquanti[sz]ation\b/i,
    /\bembedding/i,
    /\bvector search\b/i,
    /\bneural net/i,
    /\btraining\b/i,
    /\bmachine learning\b/i,
    /\bvllm\b/i,
  ],
};

function countMatches(text: string, patterns: RegExp[]): number {
  let hits = 0;
  for (const pattern of patterns) {
    if (pattern.test(text)) hits++;
  }
  return hits;
}

function scoreCategories(
  categories: readonly string[],
  addScore: (tag: TaxonomyTag, delta: number) => void,
  exactWeight: number,
  keywordWeight: number,
): void {
  for (const rawCat of categories) {
    const normalized = rawCat.trim().toLowerCase().replace(/\s+/g, '-');
    if (isTaxonomyTag(normalized)) {
      addScore(normalized, exactWeight);
      continue;
    }
    for (const tag of FIXED_TAXONOMY) {
      if (countMatches(rawCat, TAG_KEYWORDS[tag]) > 0) {
        addScore(tag, keywordWeight);
      }
    }
  }
}

/**
 * Deterministically assigns up to 3 FIXED_TAXONOMY tags to an RSS/Atom feed from its
 * feed title and recent sample items (titles, categories, and excerpts).
 */
export function deriveFeedTags(input: FeedTaggingInput): TaxonomyTag[] {
  const scores = new Map<TaxonomyTag, number>();
  const addScore = (tag: TaxonomyTag, delta: number) => {
    scores.set(tag, (scores.get(tag) ?? 0) + delta);
  };

  if (input.feedTitle) {
    for (const tag of FIXED_TAXONOMY) {
      const hits = countMatches(input.feedTitle, TAG_KEYWORDS[tag]);
      if (hits > 0) {
        addScore(tag, hits * 5);
      }
    }
  }

  for (const item of input.items.slice(0, MAX_FEED_SAMPLE_ITEMS)) {
    if (item.categories && item.categories.length > 0) {
      scoreCategories(item.categories, addScore, 3, 2);
    }
    for (const tag of FIXED_TAXONOMY) {
      const titleHits = countMatches(item.title, TAG_KEYWORDS[tag]);
      if (titleHits > 0) {
        addScore(tag, titleHits * 2.5);
      }
      if (item.excerpt) {
        const excerptHits = countMatches(item.excerpt, TAG_KEYWORDS[tag]);
        if (excerptHits > 0) {
          addScore(tag, Math.min(excerptHits, 2) * 0.75);
        }
      }
    }
  }

  const ranked = [...scores.entries()]
    .filter(([, score]) => score > 0)
    .toSorted((a, b) => b[1] - a[1]);

  const topScore = ranked[0]?.[1] ?? 0;
  if (topScore <= 0) return [];

  const minSecondaryScore = Math.max(2, topScore * 0.25);
  return ranked
    .filter(([, score], idx) => idx === 0 || score >= minSecondaryScore)
    .slice(0, MAX_TAGS_PER_ARTICLE)
    .map(([tag]) => tag);
}

/**
 * Runs a pluggable FeedTagger (defaulting to deterministic `deriveFeedTags`) and sanitizes its output.
 */
export async function resolveFeedTags(
  input: FeedTaggingInput,
  feedTagger: FeedTagger = deriveFeedTags,
): Promise<TaxonomyTag[]> {
  const raw = await feedTagger(input);
  return normalizeTaxonomyTags(raw);
}

/**
 * Deterministically assigns up to 3 tags from FIXED_TAXONOMY to an article using RSS categories,
 * keyword matching on title/excerpt, and fills remaining slots (or falls back) from feed tags.
 */
export function deriveTags(input: TaggingInput): TaxonomyTag[] {
  const scores = new Map<TaxonomyTag, number>();
  const addScore = (tag: TaxonomyTag, delta: number) => {
    scores.set(tag, (scores.get(tag) ?? 0) + delta);
  };

  // 1. Direct or keyword match on RSS/Atom <category> labels
  if (input.categories && input.categories.length > 0) {
    scoreCategories(input.categories, addScore, 6, 4);
  }

  // 2. Keyword match on title (high weight) and excerpt (moderate weight)
  for (const tag of FIXED_TAXONOMY) {
    const titleHits = countMatches(input.title, TAG_KEYWORDS[tag]);
    if (titleHits > 0) {
      addScore(tag, titleHits * 4);
    }
    const excerptHits = countMatches(input.rawExcerpt, TAG_KEYWORDS[tag]);
    if (excerptHits > 0) {
      addScore(tag, Math.min(excerptHits, 3) * 1.5);
    }
  }

  // 3. Sort matched tags by score descending
  const ranked = [...scores.entries()]
    .filter(([, score]) => score > 0)
    .toSorted((a, b) => b[1] - a[1])
    .map(([tag]) => tag);

  // 4. Fill remaining slots (up to 3) or fall back when nothing matched using the feed's tags
  const result = ranked.slice(0, MAX_TAGS_PER_ARTICLE);
  if (result.length < MAX_TAGS_PER_ARTICLE && input.sourceTags) {
    for (const tag of normalizeTaxonomyTags(input.sourceTags)) {
      if (!result.includes(tag)) {
        result.push(tag);
        if (result.length >= MAX_TAGS_PER_ARTICLE) break;
      }
    }
  }

  return result;
}
