import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'e2e',testMatch:'phase4-current.local.spec.ts',use:{channel:'chrome',baseURL:'http://127.0.0.1:4179'},reporter:'list'});
