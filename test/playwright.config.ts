import { defineConfig } from '@playwright/test';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const envPath = path.join(repoRoot, '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const defaultDbUrl =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@127.0.0.1:5432/genz_db?schema=public';
const defaultJwtSecret =
  process.env.JWT_SECRET || 'genz-e2e-test-secret-key-minimum-32-chars';
const defaultWhatsappNumber =
  process.env.WHATSAPP_BUSINESS_NUMBER || '923001234567';

const externalBaseUrl = process.env.E2E_BASE_URL;
const playwrightPort = process.env.E2E_PLAYWRIGHT_PORT || '3113';
const resolvedBaseUrl = externalBaseUrl || `http://127.0.0.1:${playwrightPort}`;

export default defineConfig({
  testDir: './browser',
  testMatch: '**/*.spec.ts',
  timeout: 30000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    channel: 'chrome',
    headless: true,
    baseURL: resolvedBaseUrl,
  },
  projects: [
    {
      name: 'desktop',
      use: {
        channel: 'chrome',
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile',
      use: {
        channel: 'chrome',
        viewport: { width: 375, height: 812 },
      },
    },
  ],
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          command: 'node dist/main.js',
          cwd: repoRoot,
          url: `http://127.0.0.1:${playwrightPort}/health`,
          reuseExistingServer: false,
          timeout: 30000,
          env: {
            ...process.env,
            PORT: playwrightPort,
            NODE_ENV: 'test',
            DATABASE_URL: defaultDbUrl,
            JWT_SECRET: defaultJwtSecret,
            WHATSAPP_BUSINESS_NUMBER: defaultWhatsappNumber,
            EMAIL_ENABLED: 'false',
            UPLOAD_DIR:
              process.env.E2E_UPLOAD_DIR ||
              path.join(repoRoot, 'uploads', 'projects'),
          },
        },
      }),
});
