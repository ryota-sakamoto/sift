interface StoredEntry {
  value: string;
  expirationTtl?: number;
  expiresAt?: number;
}

export class MemoryKVNamespace {
  public readonly store = new Map<string, StoredEntry>();
  private nowFn: () => number;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
  }

  private getValidEntry(key: string): StoredEntry | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== undefined && this.nowFn() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  async get(key: string, type?: 'text' | 'json' | { type?: 'text' | 'json' }): Promise<unknown> {
    const entry = this.getValidEntry(key);
    if (!entry) return null;
    const mode = typeof type === 'string' ? type : (type?.type ?? 'text');
    if (mode === 'json') {
      return JSON.parse(entry.value);
    }
    return entry.value;
  }

  async put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: { expirationTtl?: number; expiration?: number },
  ): Promise<void> {
    const str = typeof value === 'string' ? value : String(value);
    const entry: StoredEntry = { value: str };
    if (options?.expirationTtl !== undefined) {
      entry.expirationTtl = options.expirationTtl;
      entry.expiresAt = this.nowFn() + options.expirationTtl * 1000;
    } else if (options?.expiration !== undefined) {
      entry.expiresAt = options.expiration * 1000;
    }
    this.store.set(key, entry);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async list(options?: { prefix?: string; limit?: number; cursor?: string }) {
    const prefix = options?.prefix ?? '';
    const limit = options?.limit ?? 1000;
    const startIdx = options?.cursor ? Number.parseInt(options.cursor, 10) : 0;

    const matchingKeys: Array<{ name: string }> = [];
    for (const key of this.store.keys()) {
      if (this.getValidEntry(key) && key.startsWith(prefix)) {
        matchingKeys.push({ name: key });
      }
    }
    matchingKeys.sort((a, b) => a.name.localeCompare(b.name));

    const slice = matchingKeys.slice(startIdx, startIdx + limit);
    const nextIdx = startIdx + slice.length;
    const list_complete = nextIdx >= matchingKeys.length;

    return {
      keys: slice,
      list_complete,
      cursor: list_complete ? undefined : String(nextIdx),
      cacheStatus: null,
    };
  }

  asKVNamespace(): KVNamespace {
    return this as unknown as KVNamespace;
  }
}
