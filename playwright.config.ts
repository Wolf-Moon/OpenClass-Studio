import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const viteCLI = join(
  dirname(createRequire(import.meta.url).resolve('vite/package.json')),
  'bin/vite.js',
);
import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
const port = Number(process.env.M0_PORT ?? 5173);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('M0_PORT must be a valid port');
const baseURL = `http://127.0.0.1:${port}`;
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL,
    launchOptions: {
      downloadsPath: resolve('work/downloads'),
      ...(process.env.M0_BROWSER ? { executablePath: process.env.M0_BROWSER } : {}),
    },
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: `node "${viteCLI}" --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
  },
  reporter: [['list'], ['./tests/live-reporter.ts']],
});

