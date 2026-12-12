import { defineConfig } from '@playwright/test';

const baseURL = 'http://localhost:3101';
const mongo = process.env.MONGODB_TEST_URI;
if (!mongo || !/\/colchon[-_]test[-_a-zA-Z0-9]*(\?|$)/.test(mongo)) {
  throw new Error('Configurá MONGODB_TEST_URI con una base descartable colchon-test.');
}

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: {
    baseURL,
    browserName: process.env.PLAYWRIGHT_BROWSER === 'webkit' ? 'webkit' : 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    viewport: { width: 1350, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm start',
    url: baseURL + '/health',
    env: { MONGODB_URI: mongo, NODE_ENV: 'test', APP_ORIGIN: baseURL, PORT: '3101', HOST: '127.0.0.1' },
    timeout: 30_000,
  },
});
