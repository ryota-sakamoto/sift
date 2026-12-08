import {
  FIXED_TAXONOMY,
  MAX_TAGS_PER_ARTICLE,
  isTaxonomyTag,
  type TaxonomyTag,
} from '../shared/taxonomy';

export interface TaggingInput {
  title: string;
  rawExcerpt: string;
  categories?: string[];
  sourceTags?: TaxonomyTag[];
}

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
    /\brockdb\b|\brocksdb\b/i,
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

/**
 * Deterministically assigns up to 3 tags from FIXED_TAXONOMY using RSS categories,
 * keyword matching on title/excerpt, and optional per-source default tags.
 */
export function deriveTags(input: TaggingInput): TaxonomyTag[] {
  const scores = new Map<TaxonomyTag, number>();
  const addScore = (tag: TaxonomyTag, delta: number) => {
    scores.set(tag, (scores.get(tag) ?? 0) + delta);
  };

  // 1. Direct or keyword match on RSS/Atom <category> labels
  const categories = input.categories ?? [];
  for (const rawCat of categories) {
    const normalized = rawCat.trim().toLowerCase().replace(/\s+/g, '-');
    if (isTaxonomyTag(normalized)) {
      addScore(normalized, 6);
      continue;
    }
    for (const tag of FIXED_TAXONOMY) {
      if (countMatches(rawCat, TAG_KEYWORDS[tag]) > 0) {
        addScore(tag, 4);
      }
    }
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

  // 4. Fill remaining slots (or fallback when nothing matched) from per-source default tags
  const result = ranked.slice(0, MAX_TAGS_PER_ARTICLE);
  if (result.length === 0 && input.sourceTags) {
    for (const tag of input.sourceTags) {
      if (isTaxonomyTag(tag) && !result.includes(tag)) {
        result.push(tag);
        if (result.length >= MAX_TAGS_PER_ARTICLE) break;
      }
    }
  }

  return result;
}
