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
    // Tests start as a returning player: the first-run driving guide would block their clicks.
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4179', localStorage: [{ name: 'rushform.v4.guideSeen', value: '1' }] }] },
    launchOptions: { args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4179 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4179',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
