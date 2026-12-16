import { reportFailure } from '../lib/errors';
import { option } from '@bunli/core';
import { z } from 'zod';
import { defineCommand } from '@bunli/core';
import { spawn } from 'node:child_process';
import { buildChildEnvironment } from '../lib/agent-browser';
import { chromeProfileArgs, prepareChrome } from '../lib/chrome';

export async function runLoginCommand(chrome = prepareChrome(), launch = spawn): Promise<void> {
  console.error('Complete Facebook login and any Google verification in the dedicated Chrome window. Quit that Chrome instance when done.');
  const child = launch(chrome.executable, [
    ...chromeProfileArgs(chrome.profile),
    'https://www.facebook.com/',
  ], { stdio: 'ignore', env: buildChildEnvironment() });
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => {
      if (code === 0) resolve();
      else reject(new Error('Chrome exited unexpectedly. Close any other dedicated Chrome instance and retry facebook-cli login.'));
    });
  });
  console.error('Chrome closed. Run facebook-cli search to verify the saved session.');
}

export const loginCommand = defineCommand({
  name: 'login',
  description: 'Sign in manually with Google Chrome and quit it when done',
  options: { debug: option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'}) },
  handler: async ({flags}) => {
    try { await runLoginCommand(); } catch (error) { reportFailure(error, flags.debug); }
  },
});
