import * as fs from 'fs';
import { getEnvConfig } from './env';
import { spawnServer } from './server';

export default async function globalSetup(): Promise<void> {
  const envCfg = getEnvConfig();

  if (process.env.E2E_BASE_URL) {
    return;
  }

  const handle = await spawnServer({
    port: envCfg.e2ePort,
  });

  process.env.E2E_BASE_URL = handle.baseUrl;
  process.env.E2E_UPLOAD_DIR = handle.uploadDir;

  fs.writeFileSync(
    envCfg.stateFilePath,
    JSON.stringify({
      pid: handle.pid,
      port: handle.port,
      baseUrl: handle.baseUrl,
      uploadDir: handle.uploadDir,
    }),
    'utf8',
  );
}
