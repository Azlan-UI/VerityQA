import { defineConfig, devices } from '@playwright/test'

const ADDRESS = 'http://localhost:4199'

/** Runs against the built client. The API is played by e2e/fakeApi.ts, so no server is needed. */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { ...devices['Desktop Chrome'], baseURL: ADDRESS, trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4199 --strictPort',
    url: ADDRESS,
    timeout: 90_000,
    reuseExistingServer: !process.env.CI,
  },
})
