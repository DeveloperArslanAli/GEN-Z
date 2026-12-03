import { ChildProcess, spawn, execSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getEnvConfig } from './env';

export interface SpawnServerOptions {
  port?: number;
  uploadDir?: string;
  databaseUrl?: string;
  whatsappBusinessNumber?: string;
  emailEnabled?: string;
  startupTimeoutMs?: number;
}

export interface ServerHandle {
  port: number;
  baseUrl: string;
  uploadDir: string;
  pid: number;
  stop: () => Promise<void>;
  restart: () => Promise<ServerHandle>;
}

export function copySeededMediaToDir(targetDir: string): void {
  const { repoRoot } = getEnvConfig();
  const repoUploads = path.join(repoRoot, 'uploads', 'projects');
  fs.mkdirSync(targetDir, { recursive: true });
  if (!fs.existsSync(repoUploads)) {
    return;
  }
  const files = fs.readdirSync(repoUploads);
  for (const file of files) {
    if (/^00000000-0000-4000-8000-000000000\d+\.(png|mp4|jpg|jpeg|webp|webm)$/i.test(file)) {
      const src = path.join(repoUploads, file);
      const dest = path.join(targetDir, file);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(src, dest);
      }
    }
  }
}

async function waitForHealth(
  baseUrl: string,
  child: ChildProcess,
  getLogs: () => string,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr = 'No response';

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(
        `Server process exited prematurely with code ${child.exitCode}.\nLogs:\n${getLogs()}`,
      );
    }

    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.status === 200) {
        const body = (await res.json()) as { status?: string; database?: string };
        if (body.status === 'ok' && body.database === 'up') {
          return;
        }
        lastErr = `Unexpected /health payload: ${JSON.stringify(body)}`;
      } else {
        lastErr = `GET /health returned HTTP ${res.status}`;
      }
    } catch (err) {
      lastErr = (err as Error).message;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(
    `Timed out waiting for ${baseUrl}/health (${timeoutMs}ms). Last error: ${lastErr}\nLogs:\n${getLogs()}`,
  );
}

export async function killProcessGracefully(pid: number): Promise<void> {
  if (!pid || pid <= 0) {
    return;
  }

  try {
    process.kill(pid, 0);
  } catch {
    return; // already dead
  }

  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    // ignore
  }

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
      await new Promise((resolve) => setTimeout(resolve, 100));
    } catch {
      return;
    }
  }

  if (process.platform === 'win32') {
    try {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // ignore if already exited
    }
  } else {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // ignore
    }
  }
}

export async function spawnServer(
  options: SpawnServerOptions = {},
): Promise<ServerHandle> {
  const envCfg = getEnvConfig();
  const port = options.port ?? envCfg.e2ePort;
  const databaseUrl = options.databaseUrl ?? envCfg.databaseUrl;
  const whatsappBusinessNumber =
    options.whatsappBusinessNumber ?? envCfg.whatsappBusinessNumber;
  const emailEnabled = options.emailEnabled ?? envCfg.emailEnabled;
  const startupTimeoutMs = options.startupTimeoutMs ?? 25000;

  const uploadDir =
    options.uploadDir ||
    fs.mkdtempSync(path.join(os.tmpdir(), 'genz-e2e-uploads-'));
  copySeededMediaToDir(uploadDir);

  const distEntry = path.join(envCfg.repoRoot, 'dist', 'main.js');
  if (!fs.existsSync(distEntry)) {
    throw new Error(
      `Compiled NestJS entry not found at ${distEntry}. Run build before executing E2E tests.`,
    );
  }

  const logs: string[] = [];
  const child = spawn(process.execPath, [distEntry], {
    cwd: envCfg.repoRoot,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      JWT_SECRET: envCfg.jwtSecret,
      WHATSAPP_BUSINESS_NUMBER: whatsappBusinessNumber,
      EMAIL_ENABLED: emailEnabled,
      UPLOAD_DIR: uploadDir,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout?.on('data', (chunk: Buffer) => {
    logs.push(chunk.toString('utf8'));
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    logs.push(chunk.toString('utf8'));
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  const getLogs = () => logs.join('').slice(-6000);

  try {
    await waitForHealth(baseUrl, child, getLogs, startupTimeoutMs);
  } catch (err) {
    if (child.pid) {
      await killProcessGracefully(child.pid);
    }
    throw err;
  }

  const pid = child.pid ?? 0;

  const stop = async (): Promise<void> => {
    await killProcessGracefully(pid);
  };

  const restart = async (): Promise<ServerHandle> => {
    await stop();
    return spawnServer({
      port,
      uploadDir,
      databaseUrl,
      whatsappBusinessNumber,
      emailEnabled,
      startupTimeoutMs,
    });
  };

  return {
    port,
    baseUrl,
    uploadDir,
    pid,
    stop,
    restart,
  };
}
