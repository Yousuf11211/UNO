import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 45000,
  expect: { timeout: 5000 },
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:8788', viewport: { width: 1366, height: 768 } },
  webServer: {
    command:
      'node_modules/.bin/wrangler dev --port 8788 --ip 127.0.0.1 --persist-to .wrangler/test-' +
      Date.now(),
    url: 'http://127.0.0.1:8788/api/health',
    reuseExistingServer: false,
    timeout: 120000,
  },
})
