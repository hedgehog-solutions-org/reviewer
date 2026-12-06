import { defineConfig, devices } from '@playwright/test';
import { PORT } from './tests/e2e/server';

const config = defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/server.ts',
  workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, locale: 'en-US' },
  projects: [{ name: 'webkit', use: { ...devices['Desktop Safari'] } }],
});

export default config;
