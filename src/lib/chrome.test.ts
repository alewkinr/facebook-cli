import { expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installedChrome } from './chrome';

test('FACEBOOK_CLI_CHROME overrides discovery and must name an executable file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fb-chrome-'));
  try {
    const binary = join(dir, 'chromium');
    writeFileSync(binary, '#!/bin/sh\n');
    chmodSync(binary, 0o755);
    expect(installedChrome({ FACEBOOK_CLI_CHROME: binary })).toBe(binary);

    const plain = join(dir, 'not-executable');
    writeFileSync(plain, '');
    chmodSync(plain, 0o644);
    for (const value of ['chromium', plain, dir, join(dir, 'missing')]) {
      expect(() => installedChrome({ FACEBOOK_CLI_CHROME: value })).toThrow(expect.objectContaining({ code: 'BROWSER' }));
    }

    if (process.platform === 'darwin') {
      const app = join(dir, 'Brave Browser.app');
      mkdirSync(join(app, 'Contents/MacOS'), { recursive: true });
      const inner = join(app, 'Contents/MacOS/Brave Browser');
      writeFileSync(inner, '');
      chmodSync(inner, 0o755);
      expect(installedChrome({ FACEBOOK_CLI_CHROME: app })).toBe(inner);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
