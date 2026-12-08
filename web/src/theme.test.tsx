import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { TopBar } from './components/TopBar';
import { renderWithProviders } from './test-utils';

describe('ThemeProvider & dark mode toggle', () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
  });

  it('cycles System -> Light -> Dark -> System and persists preference', async () => {
    const user = userEvent.setup();
    renderWithProviders(<TopBar />);

    const toggle = screen.getByRole('button', { name: /Theme: System/i });
    expect(toggle).toBeInTheDocument();

    // System -> Light
    await user.click(toggle);
    expect(screen.getByRole('button', { name: /Theme: Light/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('sift:theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Light -> Dark
    await user.click(screen.getByRole('button', { name: /Theme: Light/i }));
    expect(screen.getByRole('button', { name: /Theme: Dark/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('sift:theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');

    // Dark -> System
    await user.click(screen.getByRole('button', { name: /Theme: Dark/i }));
    expect(screen.getByRole('button', { name: /Theme: System/i })).toBeInTheDocument();
    expect(window.localStorage.getItem('sift:theme')).toBe('system');
  });

  it('restores saved dark preference from localStorage on mount', () => {
    window.localStorage.setItem('sift:theme', 'dark');
    renderWithProviders(<TopBar />);

    expect(screen.getByRole('button', { name: /Theme: Dark/i })).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
