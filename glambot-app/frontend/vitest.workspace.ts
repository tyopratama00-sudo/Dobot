import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  {
    test: {
      name: 'unit',
      include: ['packages/*/test/**/*.test.ts', 'apps/booth/src/**/*.test.ts'],
      environment: 'node',
      testTimeout: 30000,
    },
  },
]);
