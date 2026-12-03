import * as fs from 'fs';
import { getEnvConfig } from './env';
import { killProcessGracefully } from './server';

interface SuiteState {
  pid?: number;
  uploadDir?: string;
}

export default async function globalTeardown(): Promise<void> {
  const envCfg = getEnvConfig();

  if (!fs.existsSync(envCfg.stateFilePath)) {
    return;
  }

  try {
    const raw = fs.readFileSync(envCfg.stateFilePath, 'utf8');
    const state = JSON.parse(raw) as SuiteState;

    if (state.pid) {
      await killProcessGracefully(state.pid);
    }

    if (state.uploadDir && fs.existsSync(state.uploadDir)) {
      fs.rmSync(state.uploadDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(envCfg.stateFilePath, { force: true });
  }
}
