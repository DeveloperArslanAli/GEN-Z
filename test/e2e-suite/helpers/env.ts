import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface E2EEnvConfig {
  repoRoot: string;
  databaseUrl: string;
  jwtSecret: string;
  whatsappBusinessNumber: string;
  emailEnabled: string;
  e2ePort: number;
  e2eRestartPort: number;
  stateFilePath: string;
}

let cachedEnv: E2EEnvConfig | null = null;

export function getEnvConfig(): E2EEnvConfig {
  if (cachedEnv) {
    return cachedEnv;
  }

  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const envFile = path.join(repoRoot, '.env');
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile });
  }

  const databaseUrl =
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/genz_db?schema=public';
  const jwtSecret =
    process.env.JWT_SECRET || 'genz-e2e-test-secret-key-minimum-32-chars';
  const whatsappBusinessNumber =
    process.env.WHATSAPP_BUSINESS_NUMBER || '923001234567';
  const emailEnabled = 'false';
  const e2ePort = Number(process.env.E2E_PORT || 3111);
  const e2eRestartPort = Number(process.env.E2E_RESTART_PORT || 3112);
  const stateFilePath = path.join(os.tmpdir(), 'genz-e2e-suite-state.json');

  cachedEnv = {
    repoRoot,
    databaseUrl,
    jwtSecret,
    whatsappBusinessNumber,
    emailEnabled,
    e2ePort,
    e2eRestartPort,
    stateFilePath,
  };

  return cachedEnv;
}
