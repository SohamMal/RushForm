import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    rollupOptions: { input: { game: 'index.html', pad: 'phone/pad.html' } },
    target: 'es2022',
    // No source maps in the hosted build (the dev server still has them).
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
