import { defineConfig } from '@playwright/test';

/**
 * Browser smoke tests. Uses the system Microsoft Edge (Chromium) via `channel: 'msedge'`, so no
 * browser download is needed on Windows. Runs against the production build (vite preview).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4179',
    channel: 'msedge',
    headless: true,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: `npx vite build ${process.env.PROF ? '--minify false' : ''} && npx vite preview --port 4179 --strictPort --host 127.0.0.1`,
    url: 'http://127.0.0.1:4179',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
