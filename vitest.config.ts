import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts', 'src/schema/**/*.ts'],
      exclude: ['**/*.test.ts', 'src/engine/testkit.ts', '**/index.ts'],
      reporter: ['text-summary', 'text'],
      // The engine is the game. Keep it well covered. Raise these, never lower them.
      thresholds: { lines: 86, functions: 88, branches: 71, statements: 82 },
    },
  },
})
