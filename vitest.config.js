import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only this checkout's tests, not the copies in .claude/worktrees.
    include: ['test/**/*.test.js'],
    setupFiles: ['./test/setup.js'],
    poolOptions: {
      forks: { singleFork: true },
    },
  },
});
