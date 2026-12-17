import { Failure } from './errors';
import { accessSync, constants, existsSync, lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { ensureSessionDir } from '../config';

export function installedChrome(): string {
  const candidates = process.platform === 'darwin'
    ? ['/Applications', join(homedir(), 'Applications')].map(dir =>
        join(dir, 'Google Chrome.app/Contents/MacOS/Google Chrome'))
    : ['/opt/google/chrome/chrome', '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome'];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    accessSync(path, constants.X_OK);
    return path;
  }
  throw new Failure('BROWSER', undefined, 'Install regular Google Chrome in its standard location and retry.');
}

function profilePaths(home: string, executable: string, allowLocked: boolean) {
  const root = join(realpathSync(home), '.facebook-cli');
  const profile = join(root, 'chrome-profile');
  // Chrome lock files can be dangling symlinks, so existsSync would miss them.
  for (const path of [root, profile, join(profile, 'Default')]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Failure('PROFILE', undefined, 'Refusing a symbolic link in the dedicated facebook-cli Chrome profile.');
    }
  }
  if (!allowLocked && profileInUse(profile)) {
    throw new Failure('PROFILE', undefined, 'Facebook CLI profile is locked. Quit the dedicated Chrome instance and finish other facebook-cli commands before retrying.');
  }
  ensureSessionDir(root);
  ensureSessionDir(profile);
  return { executable, profile };
}

export function prepareChrome(home = homedir(), executable = installedChrome()) {
  return profilePaths(home, executable, false);
}

export function marketplaceChrome(home = homedir(), executable = installedChrome()) {
  return profilePaths(home, executable, true);
}

export function chromeProfileArgs(profile: string): string[] {
  return [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check'];
}

// Let Chrome recover its own stale local lock. Never remove a lock ourselves.
export function profileInUse(profile: string): boolean {
  const path = join(profile, 'SingletonLock');
  const lock = lstatSync(path, { throwIfNoEntry: false });
  if (!lock) return false;
  if (!lock.isSymbolicLink()) return true;
  const match = readlinkSync(path).match(/^(.+)-([1-9]\d*)$/);
  if (!match || match[1] !== hostname()) return true;
  try {
    process.kill(Number(match[2]), 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH';
  }
}
