#!/usr/bin/env bun
import metadata from "../package.json";
import { createCLI } from '@bunli/core';
import { searchCommand, listingCommand } from './commands/marketplace';
import { loginCommand } from './commands/login';
import { reportFailure } from './lib/errors';

async function main() {
  const cli = await createCLI({
    name: 'facebook-cli',
    description: 'CLI tool for Facebook Marketplace',
    version: metadata.version,
  });

  cli.command(loginCommand);
  cli.command(searchCommand);
  cli.command(listingCommand);

  await cli.run();
}

main().catch((error) => {
  reportFailure(error, process.argv.includes('--debug'));
});
