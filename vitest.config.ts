import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/{config,runtime,adapters,presentation}/**/*.test.ts'],
    // Skeleton only: remove when the first configuration tests are added.
    passWithNoTests: true,
  },
});
