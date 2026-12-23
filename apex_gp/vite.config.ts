import { cpSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

/** Page changes for the CrazyGames upload: their SDK, no development labels, no browser shortcuts in text. */
const crazyGamesPage = (html: string): string => html
  .replace('<title>RUSHFORM</title>', '<title>RUSHFORM</title>\n  <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>')
  .replace(/\s*<tr><td>X<\/td>.*?<\/tr>/, '')
  .replace('<tr><td>P / Esc</td>', '<tr><td>P</td>')
  .replace('Press P or Esc to resume', 'Press P to resume')
  .replace('</style>', '  body { -webkit-user-select:none; user-select:none; }\n  </style>');

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'crazygames' ? [{
    name: 'crazygames-page', transformIndexHtml: { order: 'pre' as const, handler: crazyGamesPage },
    // The campus menu pictures with that build's made-up shop names.
    closeBundle: () => cpSync('tools/worldtour/portal', 'dist-crazygames/assets/worldtour', { recursive: true }),
  }] : [],
  build: {
    outDir: mode === 'crazygames' ? 'dist-crazygames' : 'dist',
    rollupOptions: { input: (mode === 'crazygames' ? { game: 'index.html' } : { game: 'index.html', pad: 'phone/pad.html' }) as Record<string, string> },
    target: 'es2022',
    // No source maps in the hosted build (the dev server still has them).
    sourcemap: false,
    chunkSizeWarningLimit: 900,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
}));
