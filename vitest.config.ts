import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const sharedAlias = {
  '@shared': resolve(import.meta.dirname, 'shared'),
};

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: sharedAlias },
        test: {
          name: 'worker',
          environment: 'node',
          include: ['src/**/*.test.ts', 'shared/**/*.test.ts'],
        },
      },
      {
        plugins: [react()],
        resolve: { alias: sharedAlias },
        test: {
          name: 'web',
          environment: 'happy-dom',
          setupFiles: ['./web/src/test-setup.ts'],
          include: ['web/src/**/*.test.{ts,tsx}'],
        },
      },
    ],
  },
});
