import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4179',
    channel: 'chrome',
    viewport: { width: 393, height: 852 },
    hasTouch: true,
  },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 4179 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4179',
  },
})
