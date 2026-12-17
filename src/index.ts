#!/usr/bin/env bun
import { doctorCommand } from "./commands/doctor";
import metadata from "../package.json";
import { createCLI } from '@bunli/core';
import { searchCommand, listingCommand } from './commands/marketplace';
import { loginCommand } from './commands/login';
import { savedCommand } from './commands/saved';
import { describeFailure, Failure, reportFailure } from './lib/errors';

import { listenForInterrupts, interruption } from './lib/interrupt';

async function main() {
  const cli = await createCLI({
    name: 'facebook-cli',
    description: 'CLI tool for Facebook Marketplace',
    version: metadata.version,
  });

  cli.command(loginCommand);
  cli.command(doctorCommand);
  cli.command(searchCommand);
  cli.command(listingCommand);
  cli.command(savedCommand);

  // Bunli prints validation errors and exits directly before dispatch.
  const stderr = console.error;
  const args = process.argv.slice(2);
  if (args.includes('--format=json') || args.some((arg,i) => arg === '--format' && args[i+1] === 'json')) {
    let reported = false;
    console.error = (...parts) => {
      if (String(parts[0]).startsWith('{"error":')) return stderr(...parts);
      if (!reported) stderr(JSON.stringify({error: describeFailure(new Failure('USAGE'))}));
      reported = true;
    };
  }
  const dispose = listenForInterrupts();
  try { await cli.run(); } finally {
    dispose();
    console.error = stderr;
    if (interruption.aborted) process.exitCode = 130;
  }
}

main().catch((error) => {
  reportFailure(error, process.argv.includes('--debug'));
});
