import { manualChrome } from '../lib/chrome-connection';
import { interruption } from '../lib/interrupt';
import { reportFailure } from '../lib/errors';
import { option } from '@bunli/core';
import { z } from 'zod';
import { defineCommand } from '@bunli/core';
import { spawn } from 'node:child_process';
import { buildChildEnvironment } from '../lib/agent-browser';
import { prepareChrome } from '../lib/chrome';
import { authManager } from '../lib/auth';
import { browserManager } from '../lib/browser';

// Quitting Chrome does not prove sign-in, so check the freed profile headlessly.
async function verifySession(): Promise<void> {
  browserManager.setHeadless(true);
  try {
    await authManager.ensureLoggedIn();
  } finally {
    await browserManager.close();
  }
}

export async function runLoginCommand(
  chrome = prepareChrome(),
  launch = spawn,
  verify = verifySession,
  signal = interruption,
): Promise<void> {
  console.error('Complete Facebook login and any Google verification in the dedicated Chrome window. Quit that Chrome instance when done.');
  await manualChrome(chrome, launch, buildChildEnvironment(), signal);
  if (signal.aborted) return;
  console.error('Chrome closed. Checking the saved session...');
  await verify();
  console.error('Signed in. Search and listing will reuse this session.');
}

export const loginCommand = defineCommand({
  name: 'login',
  description: 'Sign in manually with Google Chrome and quit it when done',
  options: { debug: option(z.boolean().default(false), {description: 'Show sanitized stack coordinates'}) },
  handler: async ({flags}) => {
    try { await runLoginCommand(); } catch (error) { reportFailure(error, flags.debug); }
  },
});
