import { Button } from '@radix-ui/themes';
import { FIXED_TAXONOMY, TAXONOMY_LABELS, type TaxonomyTag } from '@shared/taxonomy';

interface TopicFilterChipsProps {
  selectedTag: TaxonomyTag | null;
  onSelect: (tag: TaxonomyTag | null) => void;
  disabled?: boolean;
}

export function TopicFilterChips({
  selectedTag,
  onSelect,
  disabled = false,
}: TopicFilterChipsProps) {
  return (
    <>
      <Button
        type="button"
        size="1"
        radius="full"
        disabled={disabled}
        variant={selectedTag === null ? 'solid' : 'soft'}
        highContrast={selectedTag === null}
        onClick={() => {
          if (selectedTag !== null) onSelect(null);
        }}
      >
        All
      </Button>
      {FIXED_TAXONOMY.map((tag) => {
        const active = selectedTag === tag;
        return (
          <Button
            key={tag}
            type="button"
            size="1"
            radius="full"
            disabled={disabled}
            variant={active ? 'solid' : 'soft'}
            highContrast={active}
            onClick={() => onSelect(active ? null : tag)}
          >
            {TAXONOMY_LABELS[tag]}
          </Button>
        );
      })}
    </>
  );
}
