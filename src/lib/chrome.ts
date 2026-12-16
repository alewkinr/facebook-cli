import { accessSync, constants, existsSync, lstatSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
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
  throw new Error('Install regular Google Chrome in its standard location and retry.');
}

function profilePaths(home: string, executable: string, allowLocked: boolean) {
  const root = join(realpathSync(home), '.facebook-cli');
  const profile = join(root, 'chrome-profile');
  // Chrome lock files can be dangling symlinks, so existsSync would miss them.
  for (const path of [root, profile, join(profile, 'Default')]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error('Refusing a symbolic link in the dedicated facebook-cli Chrome profile.');
    }
  }
  if (!allowLocked && lstatSync(join(profile, 'SingletonLock'), { throwIfNoEntry: false })) {
    throw new Error('Facebook CLI profile is locked. Quit the dedicated Chrome instance and finish other facebook-cli commands before retrying.');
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
