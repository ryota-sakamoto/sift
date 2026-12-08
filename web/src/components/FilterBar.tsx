import { Button, Card, Flex, Kbd, SegmentedControl, Separator, Text } from '@radix-ui/themes';
import type { EraFilter, LengthFilter, RandomQueryFilters } from '@shared/types';
import { RefreshCw, Sparkles } from 'lucide-react';
import { TopicFilterChips } from './TopicFilterChips';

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

const LABEL_STYLE = { textTransform: 'uppercase', letterSpacing: '0.06em' } as const;

export function FilterBar({
  filters,
  onChange,
  onReroll,
  onLucky,
  isLoading = false,
  isLuckyLoading = false,
  disabled = false,
}: FilterBarProps) {
  return (
    <Card size="2" variant="surface">
      <Flex direction="column" gap="3" aria-label="Article filters">
        {/* Topic Chips */}
        <Flex align="center" gap="1" wrap="wrap">
          <Text size="1" weight="medium" color="gray" mr="2" style={LABEL_STYLE}>
            Topic
          </Text>
          <TopicFilterChips
            selectedTag={filters.tag}
            onSelect={(tag) => onChange({ ...filters, tag })}
            disabled={disabled}
          />
        </Flex>

        <Separator size="4" />

        {/* Length, Era, and Roll Actions */}
        <Flex align="center" justify="between" gap="4" wrap="wrap">
          <Flex align="center" gap="4" wrap="wrap">
            <Flex align="center" gap="2">
              <Text size="1" weight="medium" color="gray" style={LABEL_STYLE}>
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
              <Text size="1" weight="medium" color="gray" style={LABEL_STYLE}>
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
