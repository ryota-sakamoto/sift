import type { RandomQueryFilters } from '@shared/types';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../test-utils';
import { FilterBar } from './FilterBar';

const BASE_FILTERS: RandomQueryFilters = {
  count: 3,
  tag: null,
  length: 'any',
  era: 'any',
};

describe('FilterBar', () => {
  it('updates topic filter when clicking chips and clears on re-click', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(next: RandomQueryFilters) => void>();
    const onReroll = vi.fn<() => void>();
    const onLucky = vi.fn<() => void>();

    const { rerender } = renderWithProviders(
      <FilterBar
        filters={BASE_FILTERS}
        onChange={onChange}
        onReroll={onReroll}
        onLucky={onLucky}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Databases' }));
    expect(onChange).toHaveBeenCalledWith({ ...BASE_FILTERS, tag: 'database' });

    rerender(
      <FilterBar
        filters={{ ...BASE_FILTERS, tag: 'database' }}
        onChange={onChange}
        onReroll={onReroll}
        onLucky={onLucky}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Databases' }));
    expect(onChange).toHaveBeenLastCalledWith({ ...BASE_FILTERS, tag: null });
  });

  it('invokes onReroll and onLucky from embedded action buttons', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(next: RandomQueryFilters) => void>();
    const onReroll = vi.fn<() => void>();
    const onLucky = vi.fn<() => void>();

    renderWithProviders(
      <FilterBar
        filters={BASE_FILTERS}
        onChange={onChange}
        onReroll={onReroll}
        onLucky={onLucky}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Reroll/i }));
    expect(onReroll).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /Feeling Lucky/i }));
    expect(onLucky).toHaveBeenCalledTimes(1);
  });
});
