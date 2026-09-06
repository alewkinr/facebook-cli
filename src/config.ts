import { spawnSync } from 'child_process';
import { chmodSync, lstatSync, mkdirSync, realpathSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const DEFAULT_SESSION_DIR = join(homedir(), '.config', 'facebook-cli', 'sessions');

export const config = {
  facebook: {
    email: process.env.FACEBOOK_EMAIL || '',
    password: process.env.FACEBOOK_PASSWORD || '',
    sessionDir: process.env.FACEBOOK_SESSION_DIR || DEFAULT_SESSION_DIR,
    headless: process.env.FACEBOOK_HEADLESS !== 'false',
    slowMo: parseInt(process.env.FACEBOOK_SLOW_MO || '0', 10),
  },
  runtime: {
    headless: true, // Will be overridden by --headed flag
    disableDelays: false, // Test hook for deterministic browser-flow coverage
  },
  browser: {
    viewport: { width: 1920, height: 1080 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    timeout: 60000,
  },
  delays: {
    min: 1000,
    max: 5000,
  },
};

export function removeExtendedAcl(path: string, platform = process.platform): void {
  if (platform !== 'darwin') return;

  const result = spawnSync('/bin/chmod', ['-N', path], { encoding: 'utf-8' });
  if (result.error) {
    throw new Error(`Failed to remove extended access controls from Facebook session storage: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const detail = result.stderr.trim();
    throw new Error(
      `Failed to remove extended access controls from Facebook session storage${detail ? `: ${detail}` : ''}`,
    );
  }
}

export function ensureSessionDir(
  sessionDir = config.facebook.sessionDir,
  platform = process.platform,
): string {
  if (platform === 'win32') {
    throw new Error(
      'Secure Facebook session storage is not supported on Windows; cookie persistence is disabled',
    );
  }

  mkdirSync(sessionDir, { recursive: true, mode: 0o700 });

  const resolvedSessionDir = realpathSync(sessionDir);
  const sessionDirStats = lstatSync(resolvedSessionDir);
  if (!sessionDirStats.isDirectory()) {
    throw new Error('Facebook session storage must be a directory');
  }

  if (typeof process.getuid === 'function' && sessionDirStats.uid !== process.getuid()) {
    throw new Error('Facebook session storage must be owned by the current user');
  }

  removeExtendedAcl(resolvedSessionDir, platform);

  if ((sessionDirStats.mode & 0o077) !== 0) {
    chmodSync(resolvedSessionDir, 0o700);

    if ((lstatSync(resolvedSessionDir).mode & 0o077) !== 0) {
      throw new Error('Facebook session storage must not be accessible by other users');
    }
  }

  return resolvedSessionDir;
}

export function getSessionPath(sessionDir = config.facebook.sessionDir): string {
  return join(sessionDir, 'cookies.json');
}

export function validateConfig(): void {
  if (!config.facebook.email || !config.facebook.password) {
    throw new Error('FACEBOOK_EMAIL and FACEBOOK_PASSWORD must be set in .env file');
  }
}
