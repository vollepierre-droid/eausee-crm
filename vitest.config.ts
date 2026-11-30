import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    globalSetup: ['test/global-postgres.ts'],
    include: ['src/**/*.test.ts', 'test/**/*.test.ts', 'web/src/**/*.test.{ts,tsx}'],
    // Database tests create their own database: slow on a loaded machine.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
