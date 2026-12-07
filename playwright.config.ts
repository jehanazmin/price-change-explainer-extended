import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:3210', launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {} },
  webServer: { command: 'node e2e/server.mjs', url: 'http://127.0.0.1:3210/api/health', reuseExistingServer: false, timeout: 60_000 },
})
