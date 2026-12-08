import { Theme } from '@radix-ui/themes';
import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';

interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  initialEntries?: string[];
}

export function renderWithProviders(
  ui: ReactElement,
  { initialEntries = ['/'], ...options }: RenderWithProvidersOptions = {},
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <Theme appearance="light" accentColor="gray" grayColor="sand" radius="medium">
        <MemoryRouter initialEntries={initialEntries}>{children}</MemoryRouter>
      </Theme>
    );
  }

  return render(ui, { wrapper: Wrapper, ...options });
}
