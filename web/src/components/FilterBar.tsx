import { Button, Card, Flex, Kbd, SegmentedControl, Separator, Text } from '@radix-ui/themes';
import { FIXED_TAXONOMY, TAXONOMY_LABELS, type TaxonomyTag } from '@shared/taxonomy';
import type { EraFilter, LengthFilter, RandomQueryFilters } from '@shared/types';
import { RefreshCw, Sparkles } from 'lucide-react';

interface FilterBarProps {
  filters: RandomQueryFilters;
  onChange: (next: RandomQueryFilters) => void;
  onReroll: () => void;
  onLucky: () => void;
  isLoading?: boolean;
  isLuckyLoading?: boolean;
  disabled?: boolean;
}

const LENGTH_OPTIONS: Array<{ value: LengthFilter; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'quick', label: '< 5m' },
  { value: 'medium', label: '5–15m' },
  { value: 'deep', label: '> 15m' },
];

const ERA_OPTIONS: Array<{ value: EraFilter; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'recent', label: 'Recent' },
  { value: 'classic', label: 'Classic' },
];

const COUNT_OPTIONS = [3, 4, 5] as const;

export function FilterBar({
  filters,
  onChange,
  onReroll,
  onLucky,
  isLoading = false,
  isLuckyLoading = false,
  disabled = false,
}: FilterBarProps) {
  const selectTag = (tag: TaxonomyTag | null) => {
    if (filters.tag === tag) return;
    onChange({ ...filters, tag });
  };

  return (
    <Card size="2" variant="surface">
      <Flex direction="column" gap="3" aria-label="Article filters">
        {/* Topic Chips */}
        <Flex align="center" gap="1" wrap="wrap">
          <Text
            size="1"
            weight="medium"
            color="gray"
            mr="2"
            style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}
          >
            Topic
          </Text>
          <Button
            type="button"
            size="1"
            radius="full"
            disabled={disabled}
            variant={filters.tag === null ? 'solid' : 'soft'}
            highContrast={filters.tag === null}
            onClick={() => selectTag(null)}
          >
            All
          </Button>
          {FIXED_TAXONOMY.map((tag) => {
            const active = filters.tag === tag;
            return (
              <Button
                key={tag}
                type="button"
                size="1"
                radius="full"
                disabled={disabled}
                variant={active ? 'solid' : 'soft'}
                highContrast={active}
                onClick={() => selectTag(active ? null : tag)}
              >
                {TAXONOMY_LABELS[tag]}
              </Button>
            );
          })}
        </Flex>

        <Separator size="4" />

        {/* Length, Era, Card Count, and Roll Actions */}
        <Flex align="center" justify="between" gap="4" wrap="wrap">
          <Flex align="center" gap="4" wrap="wrap">
            <Flex align="center" gap="2">
              <Text
                size="1"
                weight="medium"
                color="gray"
                style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}
              >
                Length
              </Text>
              <SegmentedControl.Root
                size="1"
                value={filters.length}
                onValueChange={(value) => onChange({ ...filters, length: value as LengthFilter })}
              >
                {LENGTH_OPTIONS.map((opt) => (
                  <SegmentedControl.Item key={opt.value} value={opt.value}>
                    {opt.label}
                  </SegmentedControl.Item>
                ))}
              </SegmentedControl.Root>
            </Flex>

            <Flex align="center" gap="2">
              <Text
                size="1"
                weight="medium"
                color="gray"
                style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}
              >
                Era
              </Text>
              <SegmentedControl.Root
                size="1"
                value={filters.era}
                onValueChange={(value) => onChange({ ...filters, era: value as EraFilter })}
              >
                {ERA_OPTIONS.map((opt) => (
                  <SegmentedControl.Item key={opt.value} value={opt.value}>
                    {opt.label}
                  </SegmentedControl.Item>
                ))}
              </SegmentedControl.Root>
            </Flex>

            <Flex align="center" gap="2">
              <Text
                size="1"
                weight="medium"
                color="gray"
                style={{ textTransform: 'uppercase', letterSpacing: '0.06em' }}
              >
                Cards
              </Text>
              <SegmentedControl.Root
                size="1"
                value={String(filters.count)}
                onValueChange={(value) => onChange({ ...filters, count: Number(value) })}
              >
                {COUNT_OPTIONS.map((n) => (
                  <SegmentedControl.Item key={n} value={String(n)}>
                    {n}
                  </SegmentedControl.Item>
                ))}
              </SegmentedControl.Root>
            </Flex>
          </Flex>

          <Flex align="center" gap="2">
            <Button
              type="button"
              size="2"
              variant="outline"
              onClick={onLucky}
              disabled={isLuckyLoading}
              title="Open 1 random article in a new tab"
            >
              <Sparkles size={14} strokeWidth={2} color="var(--amber-10)" />
              I&apos;m Feeling Lucky
            </Button>

            <Button
              type="button"
              size="2"
              variant="solid"
              highContrast
              onClick={onReroll}
              disabled={isLoading}
              title="Reroll articles (Shortcut: R)"
            >
              <RefreshCw
                size={14}
                strokeWidth={2}
                className={isLoading ? 'sift-spin' : undefined}
              />
              Reroll
              <Kbd size="1">r</Kbd>
            </Button>
          </Flex>
        </Flex>
      </Flex>
    </Card>
  );
}
