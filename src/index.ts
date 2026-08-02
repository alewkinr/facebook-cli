#!/usr/bin/env bun
import { createCLI } from '@bunli/core';
import { searchCommand, listingCommand } from './commands/marketplace';
import logger from './lib/logger';

async function main() {
  const cli = await createCLI({
    name: 'facebook-cli',
    description: 'CLI tool for Facebook Marketplace',
    version: '1.0.0',
  });

  // Register marketplace commands
  cli.command(searchCommand);
  cli.command(listingCommand);

  await cli.run();
}

main().catch((error) => {
  logger.error(error, 'Unhandled error');
  process.exit(1);
});
